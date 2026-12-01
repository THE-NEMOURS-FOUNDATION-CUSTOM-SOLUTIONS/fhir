import warnings

import numpy as np

from config import config

warnings.simplefilter(action='ignore', category=FutureWarning)
import json
import html
import math
import re
from model import EncDec2
from fhirclient.models.condition import Condition
from fhirclient.models.medicationrequest import MedicationRequest
from fhirclient.models.observation import Observation
from fhirclient.models.patient import Patient
from datetime import date
import pandas as pd
import importlib
import torch
import model as model

importlib.reload(model)

person_id = 820427166

# Folders next to this file (see config.py), so they don't depend on the debug setting or the working folder.
data_folder = config["DATA_DIR"]
model_folder = config["MODEL_DIR"]
model_folder_reg = config["MODEL_DIR_REG"]


# Under-2 growth features (BMIp_Change_*), rebuilt to match training (Nov 2026).
# Training (Mehak Gupta, ObesityPrediction/cohort_selection_2.ipynb and the paper's supplementary Section B.4):
#   weight-for-length percentile per window -> % change between consecutive windows -> pd.qcut bins.
# Bin edges below are the qcut edges Mehak printed from her notebook. She printed 4 unlabeled sets; they are
# taken in order as the 6, 9, 12 and 18-month columns (the 3-month column has no earlier value to change from).
WFL_CHANGE_EDGES = {
    6: [-0.97, -0.16666667, 0.0, 0.5, 32.33333333],
    9: [-0.97, -0.07216495, 0.0, 0.2, 32.33333333],
    12: [-0.97, -0.16666667, 0.0, 0.05555556, 32.33333333],
    18: [-0.97, -0.07216495, 0.0, 32.33333333],
}
WFL_WINDOWS = [3, 6, 9, 12, 18, 24]  # percentile at t = latest measurement in (previous t, t] months
_WFL_LMS = {}


def wfl_percentile(length_cm, weight_kg, sex):
    """WHO weight-for-length percentile (0-100) from the L/M/S values in data/wfl_b.csv / wfl_g.csv."""
    from scipy.stats import norm
    key = 'b' if str(sex).lower().startswith('m') else 'g'
    if key not in _WFL_LMS:
        _WFL_LMS[key] = pd.read_csv(data_folder + f"wfl_{key}.csv")
    lms = _WFL_LMS[key]
    if not (lms['Length'].min() <= length_cm <= lms['Length'].max()):
        return float('nan')
    row = lms.iloc[(lms['Length'] - length_cm).abs().argmin()]
    L, M, S = float(row['L']), float(row['M']), float(row['S'])
    z = math.log(weight_kg / M) / S if abs(L) < 1e-9 else ((weight_kg / M) ** L - 1) / (L * S)
    return float(norm.cdf(z) * 100)


def _qcut_bin(value, edges):
    """Bin like pd.qcut(labels=False): (e0, e1] -> 0, (e1, e2] -> 1, ...; values outside the range go to the end bins."""
    return sum(1 for e in edges[1:-1] if value > e)


def calculate_wfl_stage(height, weight, map_dict, sex):
    ih = height.sort_values(by=['age'])
    iw = weight.sort_values(by=['age'])

    # 1) weight-for-length percentile per window (latest weight in the window, latest height up to then)
    pct = {}
    prev = 0
    for t in WFL_WINDOWS:
        w = iw[(iw['age'] > prev) & (iw['age'] <= t)]
        h = ih[ih['age'] <= t]
        pct[t] = wfl_percentile(float(h['value'].iloc[-1]), float(w['value'].iloc[-1]), sex) if len(w) and len(h) else float('nan')
        prev = t
    # 2) fill gaps like the notebook: zeros -> missing, then backward fill, then forward fill
    series = pd.Series(pct).replace(0, float('nan')).bfill().ffill()

    stage_list = []
    for t in [6, 9, 12, 18]:
        i = WFL_WINDOWS.index(t)
        before, now = series[WFL_WINDOWS[i - 1]], series[t]
        if pd.notna(before) and pd.notna(now) and before > 0:
            change = (now - before) / before
        else:
            change = 0.0  # no usable data: treat as "no change"
        stage_list.append('BMIp_Change_' + str(_qcut_bin(change, WFL_CHANGE_EDGES[t])))

    # 3) weight status at 24 months (underweight / normal / overweight / obesity), as before
    hv = ih[ih['age_dict'] <= 24]['value']
    wv = iw[iw['age_dict'] <= 24]['value']
    status = None
    if len(hv) and len(wv):
        try:
            status, _ = calc_bmip({'height': hv.iloc[-1], 'weight': wv.iloc[-1], 'sex': sex, 'age': 24}, map_dict)
        except (IndexError, ValueError):
            status = None  # length outside the WFL table
    stage_list.append(status if status else 'Normal')

    return pd.DataFrame({'age_dict': [6, 9, 12, 18, 24], 'stage': stage_list})


def interpolate(df):
    idf = df.copy()
    idf.index = idf['age_dict']
    exist = set(idf['age_dict'].values.tolist())
    all = set(range(0, 25))
    missing = all - exist
    missing = list(missing)
    missing.sort()
    for m in missing:
        idf.loc[m] = None
    idf.interpolate(method='linear', limit_direction='forward')
    return idf


def process_input(data, map_dict):
    medication_list = []
    observation_list = []
    condition_list = []

    if data['medications']:
        for medication in data['medications']:
            medication_list.append(MedicationRequest(medication["resource"], False))
    if data['observations']:
        for observation in data['observations']:
            observation_list.append(Observation(observation["resource"], False))
    if data['conditions']:
        for condition in data['conditions']:
            condition_list.append(Condition(condition["resource"], False))
    patient = Patient(data['patient'])
    ####################################################################################################################
    medication_df = pd.DataFrame(columns=['system', 'code', 'display', 'date'])
    for idx, medication in enumerate(medication_list):
        curr = pd.DataFrame({'system': medication.medicationCodeableConcept.coding[0].system,
                             'code': medication.medicationCodeableConcept.coding[0].code,
                             'display': medication.medicationCodeableConcept.coding[0].display,
                             'date': medication.authoredOn.date}, index=[idx])
        medication_df = pd.concat([medication_df, curr], ignore_index=True)
    ####################################################################################################################
    observation_df = pd.DataFrame(columns=['system', 'code', 'display', 'value', 'unit', 'date'])
    for idx, observation in enumerate(observation_list):
        curr = pd.DataFrame({'system': observation.code.coding[0].system,
                             'code': observation.code.coding[0].code,
                             'display': observation.code.coding[0].display,
                             'value': observation.valueQuantity.value if observation.valueQuantity else None,
                             'unit': observation.valueQuantity.unit if observation.valueQuantity else None,
                             'date': observation.effectiveDateTime.date}, index=[idx])
        observation_df = pd.concat([observation_df, curr], ignore_index=True)
    ####################################################################################################################
    condition_df = pd.DataFrame(columns=['system', 'code', 'display', 'date'])
    for idx, condition in enumerate(condition_list):
        curr = pd.DataFrame({'system': condition.code.coding[0].system,
                             'code': condition.code.coding[0].code,
                             'display': condition.code.coding[0].display,
                             'date': condition.onsetDateTime.date}, index=[idx])
        condition_df = pd.concat([condition_df, curr], ignore_index=True)

    ####################################################################################################################
    ####################################################################################################################
    #################  split BMI% form other selected observatiions #############
    bmi_df = observation_df[observation_df['code'] == '39156-5']
    observation_df = observation_df[observation_df['code'] != '39156-5']
    ###################  calculate WFL for 6,9,12,18,24  ########################
    dob = pd.to_datetime(patient.birthDate.date, utc=True)

    height = observation_df[observation_df['code'] == '8302-2'][['date', 'value']]
    weight = observation_df[observation_df['code'] == '29463-7'][['date', 'value']]

    height = add_age(height, dob)
    weight = add_age(weight, dob)

    bmi_stage_df = calculate_wfl_stage(height, weight, map_dict, patient.gender.capitalize())
    ################# Calculate BMI based on Height&Weight ######################

    bmi = pd.merge(height, weight, on='date', how='inner')
    bmi['value'] = (bmi['value_y'] * 10000) / (bmi['value_x'] ** 2)

    bmi['code'] = '39156-5'
    bmi['display'] = 'Body mass index (BMI) [Ratio]'
    bmi['system'] = 'http://loinc.org'
    bmi['unit'] = 'kg/m2'
    bmi = bmi[['system', 'code', 'display', 'value', 'unit', 'date']]

    bmi_df = pd.concat([bmi, bmi_df], ignore_index=True)
    bmi_df.drop_duplicates(subset=['value', 'code', 'date'], inplace=True)

    # TODO: FAMILY HISTORY
    ########################## Calculate Age ################################
    dob = pd.to_datetime(patient.birthDate.date, utc=True)
    medication_df = add_age(medication_df, dob)
    observation_df = add_age(observation_df, dob)
    condition_df = add_age(condition_df, dob)
    bmi_df = add_age(bmi_df, dob)

    return {'medications': medication_df, 'observations': observation_df, 'conditions': condition_df,
            'patient': patient, 'family_history': None, 'bmi': bmi_df, 'bmi_stage': bmi_stage_df,
            'coverage': data.get('coverage') or []}


# Payer (Nov 2026): read from the insurance records the page sends (FHIR Coverage, or the insurer named on claims),
# mapped to the model's payer categories from training: 'Medicaid/sCHIP' (public), 'Private/Commercial', 'NI' (no info).
_PUBLIC_PAYER = re.compile(r"medicaid|medicare|\bs?chip\b|tricare|champus|medi-cal|masshealth|\bpublic\b|government", re.I)
_NO_PAYER = re.compile(r"no[_ ]insurance|uninsured|self[- ]?pay|\bnone\b", re.I)
_NOT_MEDICAL = re.compile(r"\bdental\b|\bvision\b", re.I)


def payer_from_coverage(coverage):
    """Return (model payer category, the insurance text it was based on). Uses the most recent record that names an insurer."""
    recs = [c for c in (coverage or []) if isinstance(c, dict) and str(c.get('text') or '').strip()
            and not _NOT_MEDICAL.search(str(c.get('text')))]
    if not recs:
        return 'NI', 'no insurance record'
    latest = max(recs, key=lambda c: str(c.get('date') or ''))
    text = str(latest['text'])
    if _NO_PAYER.search(text):
        return 'NI', text
    if _PUBLIC_PAYER.search(text):
        return 'Medicaid/sCHIP', text
    return 'Private/Commercial', text


def add_age(df, dob):
    df['date'] = pd.to_datetime(df['date'], utc=True)
    df['age'] = (df['date'] - dob).dt.days / 30.4
    df['age_dict'] = df['age'].apply(lambda x: math.ceil(x) if x <= 24 else math.ceil(x / 12) + 22)
    # df = df[df['age_dict'] <= 32] # TODO
    df = df.sort_values(by=['age'])
    return df


def map_concept_codes(prrocessed_data, map_dict):
    loinc2concept = map_dict["loinc2concept"]
    snomed2desc = map_dict["snomed2desc"]
    rxcode2concept = map_dict["rxcode2concept"]
    atc_map = map_dict["atc_map"]
    feat_vocab = map_dict["feat_vocab"]
    meas_q = map_dict["meas_quartiles"]

    obs_df = prrocessed_data['observations']
    cond_df = prrocessed_data['conditions']
    med_df = prrocessed_data['medications']
    bmi_stage_df = prrocessed_data['bmi_stage']
    bmi_df = prrocessed_data['bmi']
    ############################### Map Medication Codes ################################
    # 'system', 'code', 'display', 'date', 'age', 'age_dict'
    med_df['concept_id'] = med_df['code'].apply(lambda x: rxcode2concept.get(str(x).strip(), -111))
    med_df['atc_3_code'] = med_df['concept_id'].apply(lambda x: atc_map.get(str(x).strip(), -222))
    med_df['feat_dict'] = med_df['atc_3_code'].apply(lambda x: feat_vocab.get(x, -333))
    med_df = med_df[med_df['feat_dict'] != -333]
    ############################### Map Observation Codes ################################
    # 'system', 'code', 'display', 'value', 'unit', 'date', 'age', 'age_dict'
    obs_df['concept_id'] = obs_df['code'].apply(lambda x: loinc2concept.get(str(x).strip(), -666))
    obs_df = obs_df[obs_df['concept_id'] != -666]
    obs_df.loc[:, 'quartile'] = obs_df.apply(lambda x: calc_q(x.concept_id, x.value, meas_q), axis=1)
    obs_df.loc[:, 'range_code'] = obs_df['concept_id'].astype(str) + "_" + obs_df['quartile'].astype(str)
    obs_df.loc[:, 'feat_dict'] = obs_df['range_code'].map(feat_vocab)
    obs_df = obs_df.drop(['range_code'], axis=1)
    ############################### Feed BMI (after age 2) to the model ################################
    # process_input() splits BMI rows out of the observations (for the chart), which meant the model's
    # yearly BMI decoder feature (LOINC 39156-5 -> concept 3038553, quantized by meas_q) was always missing.
    # Under 24 months the model uses the WFL stage features (bmi_stage) instead, so only add later BMIs.
    bmi_concept = loinc2concept.get('39156-5')
    if bmi_concept is not None and len(bmi_df):
        bmi_obs = bmi_df[(bmi_df['age_dict'] > 24) & bmi_df['value'].notna()].copy()
        if len(bmi_obs):
            bmi_obs['concept_id'] = bmi_concept
            bmi_obs['quartile'] = bmi_obs['value'].apply(lambda v: calc_q(bmi_concept, float(v), meas_q))
            bmi_obs['feat_dict'] = (bmi_obs['concept_id'].astype(str) + "_" + bmi_obs['quartile']).map(feat_vocab)
            bmi_obs = bmi_obs[bmi_obs['feat_dict'].notna()]
            obs_df = pd.concat([obs_df, bmi_obs[obs_df.columns.intersection(bmi_obs.columns)]],
                               ignore_index=True).sort_values(by=['age'])
    ############################### Feed BMI percentile (after age 2) ################################
    # The model was trained with BMI-for-age percentile (LOINC 59576-9 -> concept 40762638) as a separate
    # yearly input. The app only used it when the source sent that exact observation, so it was usually
    # missing. Compute it from BMI with the CDC L/M/S table when the source didn't provide one.
    pct_concept = loinc2concept.get('59576-9')
    if pct_concept is not None and bmi_concept is not None and len(bmi_df):
        sex_code = 2 if str(prrocessed_data['patient'].gender).lower() == 'female' else 1
        have = set(obs_df.loc[obs_df['concept_id'].astype(str) == str(pct_concept), 'age_dict'])
        pct_obs = bmi_df[(bmi_df['age_dict'] > 24) & bmi_df['value'].notna() & ~bmi_df['age_dict'].isin(have)].copy()
        if len(pct_obs):
            pct_obs['value'] = pct_obs.apply(lambda r: bmi_to_percentile(float(r['value']), float(r['age']), sex_code), axis=1)
            pct_obs['code'], pct_obs['display'] = '59576-9', 'Body mass index (BMI) [Percentile] Per age and sex'
            pct_obs['unit'] = '%'
            pct_obs['concept_id'] = pct_concept
            pct_obs['quartile'] = pct_obs['value'].apply(lambda v: calc_q(pct_concept, float(v), meas_q))
            pct_obs['feat_dict'] = (pct_obs['concept_id'].astype(str) + "_" + pct_obs['quartile']).map(feat_vocab)
            pct_obs = pct_obs[pct_obs['feat_dict'].notna()]
            obs_df = pd.concat([obs_df, pct_obs[obs_df.columns.intersection(pct_obs.columns)]],
                               ignore_index=True).sort_values(by=['age'])
    ############################### Feed BMI z-score (after age 2) ################################
    # Confirmed by Mehak Gupta (Nov 2026): concept 2000000043 is "BMI for age z score NHANES 2000", i.e. the
    # CDC 2000 BMI-for-age z-score (the same CDC 2000 L/M/S table as data/bmip.csv). It has no LOINC code, so
    # the app computes it from BMI.
    z_concept = '2000000043'
    if bmi_concept is not None and len(bmi_df) and z_concept in meas_q.index:
        sex_code = 2 if str(prrocessed_data['patient'].gender).lower() == 'female' else 1
        z_obs = bmi_df[(bmi_df['age_dict'] > 24) & bmi_df['value'].notna()].copy()
        if len(z_obs):
            z_obs['value'] = z_obs.apply(lambda r: bmi_to_zscore(float(r['value']), float(r['age']), sex_code), axis=1)
            z_obs['code'], z_obs['display'] = 'bmi-zscore', 'BMI-for-age z-score (computed, CDC)'
            z_obs['unit'] = 'z'
            z_obs['concept_id'] = z_concept
            z_obs['quartile'] = z_obs['value'].apply(lambda v: calc_q(z_concept, float(v), meas_q))
            z_obs['feat_dict'] = (z_concept + "_" + z_obs['quartile']).map(feat_vocab)
            z_obs = z_obs[z_obs['feat_dict'].notna()]
            obs_df = pd.concat([obs_df, z_obs[obs_df.columns.intersection(z_obs.columns)]],
                               ignore_index=True).sort_values(by=['age'])
    ############################### Map Conditions Codes ################################
    # 'system', 'code', 'display', 'date', 'age', 'age_dict'
    cond_df['feat'] = cond_df['code'].apply(lambda x: snomed2desc.get(str(x).strip(), -444))
    cond_df['feat_dict'] = cond_df['feat'].apply(lambda x: feat_vocab.get(str(x).strip(), -555))
    cond_df = cond_df[cond_df['feat_dict'] != -555]
    ############################### Map BMIp Codes ################################
    bmi_df['feat_dict'] = 144
    bmi_stage_df['feat_dict'] = bmi_stage_df['stage'].apply(lambda x: feat_vocab.get(str(x).strip(), 244))

    prrocessed_data['observations'] = obs_df
    prrocessed_data['conditions'] = cond_df
    prrocessed_data['medications'] = med_df
    prrocessed_data['bmi_stage'] = bmi_stage_df
    prrocessed_data['bmi'] = bmi_df
    return prrocessed_data


def extract_representations(processed_data, map_dict, obser_pred_wins):
    demo = extract_demo_data(processed_data, map_dict)
    enc = extract_enc_data(processed_data)
    dec = extract_dec_data(processed_data, map_dict, obser_pred_wins)
    # Always duplicate: the encoder squeezes a batch of 1 into a 1-D tensor, which breaks the decoder.
    # (Previously skipped for age-2 patients, whose decoder frame is empty, causing a crash.)
    demo, enc, dec = duplicate(demo, enc, dec)

    return {"demo": demo, "enc": enc, "dec": dec}


def duplicate(demo, enc, dec):
    demo2 = demo.copy()
    demo2['person_id'] = demo2['person_id'] + 1000
    demo = pd.concat([demo, demo2], ignore_index=True)

    enc2 = enc.copy()
    enc2['person_id'] = enc2['person_id'] + 1000
    enc = pd.concat([enc, enc2], ignore_index=True)

    if len(dec):
        dec2 = dec.copy()
        dec2['person_id'] = dec2['person_id'] + 1000
        dec = pd.concat([dec, dec2], ignore_index=True)

    return demo, enc, dec


def extract_demo_data(data, map_dict):
    demoVocab = map_dict["demo_vocab"]

    ### Mehak used race/eth vice versa wrongly
    # Eth_label_list = ['NI', 'White', 'Black', 'Some Other Race', 'Asian']
    # Race_label_list = ['Non-Hispanic', 'Hispanic', 'NI']
    # Sex_list = ['Female', 'Male']
    # payer_y_list = ['Medicaid/sCHIP', 'Private/Commercial', 'NI']
    # HL7_race_list =     ["American Indian or Alaska Native", "Asian", "Black or African American", "Native Hawaiian or Other Pacific Islander", "White", "Other Race"]
    if data["patient"].extension:
        eth = data["patient"].extension[1].extension[0].valueCoding.display
        race = data["patient"].extension[0].extension[0].valueCoding.display
    else:
        eth, race = 'NI', 'NI'

    sex = data["patient"].gender.capitalize()
    payer, _ = payer_from_coverage(data.get('coverage'))  # was hard-coded to 'Medicaid/sCHIP' for every child
    coi = 'COI_2'  # TODO

    if eth == "Hispanic or Latino":
        eth = 'Hispanic'
    else:
        eth = 'Non-Hispanic'

    race_dict = {"American Indian or Alaska Native": 'Some Other Race',
                 "Asian": 'Asian',
                 "Black or African American": 'Black',
                 "Native Hawaiian or Other Pacific Islander": 'Some Other Race',
                 "White": 'White',
                 "Other Race": 'Some Other Race'}
    race = race_dict.get(race, 'NI')

    patient_dict = {}
    patient_dict["person_id"] = person_id
    patient_dict["Eth_dict"] = demoVocab.get(race, -1111)  ### race/eth are swapped in the Mehaks vocab
    patient_dict["Race_dict"] = demoVocab.get(eth, -1111)
    patient_dict["Sex_dict"] = demoVocab.get(sex, -1111)
    patient_dict["Payer_dict"] = demoVocab.get(payer, -1111)
    patient_dict["COI_dict"] = demoVocab.get(coi, -1111)

    df = pd.DataFrame(patient_dict, index=[0])

    return df


def extract_enc_data(processed_data):
    # person_id	Age	value	feat_dict	age_dict

    cols_name = ["person_id", "Age", "value", "feat_dict", "age_dict"]
    df = pd.DataFrame(columns=cols_name)

    cond = processed_data['conditions']
    for index, row in cond.iterrows():
        new_row = [person_id, row['age'], row['code'], row['feat_dict'], row['age_dict']]
        df = pd.concat([df, pd.DataFrame([new_row], columns=cols_name)], ignore_index=True)

    med = processed_data['medications']
    for index, row in med.iterrows():
        new_row = [person_id, row['age'], row['code'], row['feat_dict'], row['age_dict']]
        df = pd.concat([df, pd.DataFrame([new_row], columns=cols_name)], ignore_index=True)

    obs = processed_data['observations']
    for index, row in obs.iterrows():
        new_row = [person_id, row['age'], row['code'], row['feat_dict'], row['age_dict']]
        df = pd.concat([df, pd.DataFrame([new_row], columns=cols_name)], ignore_index=True)

    bmi = processed_data['bmi_stage']
    for index, row in bmi.iterrows():
        new_row = [person_id, row['age_dict'], row['stage'], row['feat_dict'], row['age_dict']]
        df = pd.concat([df, pd.DataFrame([new_row], columns=cols_name)], ignore_index=True)

    # TODO: FAMILY HISTORY
    # fam = processed_data['family_history']
    # for index, row in fam.iterrows():
    #     # df = df.append({"person_id": person_id, "Age": row['age'], "value": 1, "feat_dict": row['feat_dict'], "age_dict": row['age_dict']}, ignore_index=True)
    #     new_row = [person_id, row['age'], row['code'], row['feat_dict'], row['age_dict']]
    #     df = pd.concat([df, pd.DataFrame([new_row], columns=cols_name)], ignore_index=True)

    ### filter based on age
    df = df[df['age_dict'] <= 24]
    ### filter unknowns
    df = df[df['feat_dict'] > 0]
    ### sort based on age
    df = df.sort_values(by=['age_dict'])
    df['feat_dict'] = df['feat_dict'].astype(int)
    df['age_dict'] = df['age_dict'].astype(int)
    return df


def extract_dec_data(data, map_dict, obser_pred_wins):
    if obser_pred_wins['obser_max'] >= 3:
        obser_max_dict_value = obser_pred_wins['obser_max'] + 22
    else:
        return pd.DataFrame()
    d = map_dict['feat_vocab']
    dec_features = map_dict['dec_features']
    med, obs, cond = data['medications'], data['observations'], data['conditions']

    # decoder representation
    dr = pd.DataFrame(columns=dec_features['name'].values.tolist())

    # time_windows -> tw
    for tw in range(25, obser_max_dict_value + 1):
        med_t = med[med['age_dict'] == tw]
        obs_t = obs[obs['age_dict'] == tw]
        cond_t = cond[cond['age_dict'] == tw]

        dr = pd.concat([dr, pd.DataFrame({'person_id': [person_id], 'age_dict': [tw]})], ignore_index=True)
        for i, f in dec_features.iterrows():
            ############## medication ################
            if f['type'] == 'med':
                if med_t[med_t['atc_3_code'] == f['name']].shape[0] > 0:
                    dr.loc[dr.age_dict == tw, f['name']] = d[f['name']]
                else:
                    dr.loc[dr.age_dict == tw, f['name']] = d[f['name']]  # d['0.0']
            ############## condition ################
            elif f['type'] == 'cond':
                if cond_t[cond_t['display'] == f['name']].shape[0] > 0:
                    dr.loc[dr.age_dict == tw, f['name']] = d[f['name']]
                else:
                    dr.loc[dr.age_dict == tw, f['name']] = d[f['name']]  # d['0.0']

            ############## observation ################
            elif f['type'] == 'meas':
                curr_obs = obs_t[obs_t['concept_id'] == f['name']]
                if curr_obs.shape[0] > 0:
                    dr.loc[dr.age_dict == tw, f['name']] = curr_obs.head(1)['feat_dict'].values[0]
                else:
                    dr.loc[dr.age_dict == tw, f['name']] = d['0.0']
            ############# TODO: FAMILY HISTORY #########
            elif f['type'] == 'fh':
                dr.loc[dr.age_dict == tw, f['name']] = d[f['name']]

    return dr


def _read_lookup(name):
    """Read one code lookup table from data/<name>.json.
    These were pickle files until Dec 2026; loading a pickle can run code, so they were converted to JSON with
    identical contents. Stored as [key, value] pairs because some tables mix number and text keys (e.g. 0 and
    'Black' in demoVocab), which plain JSON objects would turn into text."""
    with open(data_folder + name + '.json', encoding='utf-8') as f:
        return {k: v for k, v in json.load(f)}


def read_mapping_dicts():
    print("Reading mapping dictionaries...")

    wflb = pd.read_csv(data_folder + "wfl_b.csv", dtype={'Length': float, 'P5': float, 'P85': float, 'P95': float})
    wflg = pd.read_csv(data_folder + "wfl_g.csv", dtype={'Length': float, 'P5': float, 'P85': float, 'P95': float})
    bmip = pd.read_csv(data_folder + "bmip.csv", dtype={'Agemos': float, 'P5': float, 'P85': float, 'P95': float})

    wflb = wflb[['Length', 'P5', 'P85', 'P95']]
    wflg = wflg[['Length', 'P5', 'P85', 'P95']]
    bmip = bmip[['Agemos', 'Sex', 'P5', 'P85', 'P95']]
    bmip['Sex'] = bmip['Sex'].map({1: 'Female', 2: 'Male'})
    wflb['Sex'] = 'Male'
    wflg['Sex'] = 'Female'
    wfl = pd.concat([wflb, wflg])

    dec_features = pd.read_csv(data_folder + 'dec_features.csv', header=0)
    meas_quartiles = pd.read_csv(data_folder + 'meas_q_intervals.csv', header=0)
    meas_quartiles['col_name'] = meas_quartiles['col_name'].astype(str).apply(lambda x: x[:-2])
    meas_quartiles = meas_quartiles.set_index('col_name')

    loinc2concept = _read_lookup('loinc2concept')
    snomed2desc = _read_lookup('snomed2desc')
    rxcode2concept = _read_lookup('rxcode2conceptid')
    atc_map = _read_lookup('atc_map')
    feat_vocab = _read_lookup('featVocab')
    demoVocab = _read_lookup('demoVocab')

    return {"meas_quartiles": meas_quartiles, "loinc2concept": loinc2concept, "snomed2desc": snomed2desc,
            "rxcode2concept": rxcode2concept, "atc_map": atc_map, "feat_vocab": feat_vocab,
            "dec_features": dec_features, 'bmip': bmip, 'wfl': wfl, 'demo_vocab': demoVocab}


def calc_bmip(data, map_dict):
    # >0 <=5 'Underweight'
    # >=5 <85 'Normal'
    # >=85 & <95 'Overweight'
    # >=95 'Obesity'
    bmip = map_dict['bmip']
    wfl = map_dict['wfl']

    sex = data['sex']
    age = data['age']
    if age <= 24:
        row = wfl[(wfl['Length'] == int(data['height'])) & (wfl['Sex'] == sex)].iloc[0]
        if row['P5'] > data['weight']:
            return 'Underweight', "BMIp_Change_0"
        elif row['P5'] <= data['weight'] < row['P85']:
            return 'Normal', "BMIp_Change_1"
        elif row['P85'] <= data['weight'] < row['P95']:
            return 'Overweight', "BMIp_Change_2"
        elif row['P95'] <= data['weight']:
            return 'Obesity', "BMIp_Change_3"
        else:
            return 'Not Available'
    else:
        age = round(age, 0) + 0.5
        row = bmip[(bmip['Agemos'] == age) & (bmip['Sex'] == sex)].iloc[0]
        if row['P5'] > data['bmi']:
            return 'Underweight', "BMIp_Change_0"
        elif row['P5'] <= data['bmi'] < row['P85']:
            return 'Normal', "BMIp_Change_1"
        elif row['P85'] <= data['bmi'] < row['P95']:
            return 'Overweight', "BMIp_Change_2"
        elif row['P95'] <= data['bmi']:
            return 'Obesity', "BMIp_Change_3"
        else:
            return 'Not Available'


_CDC_LMS = None


def bmi_to_zscore(bmi, age_months, sex_code):
    """CDC BMI-for-age z-score from the L/M/S values in data/bmip.csv. sex_code: 1 = male, 2 = female."""
    global _CDC_LMS
    if _CDC_LMS is None:
        _CDC_LMS = pd.read_csv(data_folder + "bmip.csv")
    lms = _CDC_LMS[_CDC_LMS['Sex'] == sex_code]
    row = lms.iloc[(lms['Agemos'] - age_months).abs().argmin()]
    L, M, S = float(row['L']), float(row['M']), float(row['S'])
    return math.log(bmi / M) / S if abs(L) < 1e-9 else ((bmi / M) ** L - 1) / (L * S)


def bmi_to_percentile(bmi, age_months, sex_code):
    """CDC BMI-for-age percentile (0-100)."""
    from scipy.stats import norm
    return float(norm.cdf(bmi_to_zscore(bmi, age_months, sex_code)) * 100)


def calc_q(concept_id, value, meas_q):
    # Training (ObesityPrediction/cohort_selection_2.ipynb) bucketed every measurement with
    # pd.qcut(values, 5, labels=False): bucket 0 = [min, 20th pct], 1 = (20th, 40th], ... 4 = above the 80th.
    # meas_q_intervals.csv stores the first five bin edges: q1 = min, q2 = 20th ... q5 = 80th percentile.
    # (The previous version compared against q1, the minimum, so every value landed one bucket too high
    # and q5 was never used.)
    if concept_id in meas_q.index:
        qs = meas_q.loc[concept_id]
        edges = [qs['q2'], qs['q3'], qs['q4'], qs['q5']]
        return str(sum(1 for e in edges if value > e))
    else:
        return "-999"


def determine_observ_predict_windows(prrocessed_data):
    age = round((date.today() - prrocessed_data['patient'].birthDate.date).days / 365)

    if 6 >= age >= 2:
        obser_max = age
    else:
        obser_max = -10
    return {"obser_max": obser_max}


def return_model(path, linear_size, time, has_med=False, task="classification"):
    model_config = {
        "device": torch.device('cpu'),
        "feat_vocab_size": 490,
        "age_vocab_size": 33,
        "demo_vocab_size": 23,
        "embed_size": 256,
        "rnn_size": 512,
        "batch_size": 200,
        "latent_size": 256,
        "time": time,
        "linear_size": linear_size,
        "has_med": has_med,
        "rnn_layers": 2,
        "task": task
    }
    model = EncDec2(model_config)
    model.load_state_dict(torch.load(path, map_location=model_config["device"], weights_only=True))
    return model


# Risk outputs that can't be used (checked Nov 30 2026):
# - The age-6 risk model file (new_saved_models_d/obsNew_4.tar) was never trained: every layer's weights are still
#   within ~1.1-2.2x their random starting range (the trained files are 6-18x), and it was saved from a separate GPU
#   run. The Nov 30 re-send is byte-identical to the Feb 2024 copy in git history, and both have the same weights as
#   this file. Its outputs are in the thousands, so sigmoid gives 0% (or 100%) for every child. main.py skips it;
#   regression still runs at age 6.
UNTRAINED_RISK_MODELS = {6}
# Trained risk heads give raw outputs (logits) within about +-5 on real inputs. Far outside that, sigmoid returns
# 0% or 100% whatever the child's data, e.g. the age-5 model's first year (age 6) sits near -400 for every child.
MAX_PLAUSIBLE_LOGIT = 20


def load_models():
    models = {}

    # NOTE: all five regression checkpoints have the age-6 architecture (decoder input 2688 = 4 yearly
    # windows), so only models[6][1] can actually run. main.py checks this before calling them.
    models[2] = [return_model(model_folder + 'obsNew_0.tar', [1664, 256], 8),
                 return_model(model_folder_reg + 'obsNew_0.tar', [2688, 512], 4, has_med=True, task="regression")]
    models[3] = [return_model(model_folder + 'obsNew_1.tar', [1920, 256], 7),
                 return_model(model_folder_reg + 'obsNew_1.tar', [2688, 512], 4, has_med=True, task="regression")]
    models[4] = [return_model(model_folder + 'obsNew_2.tar', [2176, 256], 6),
                 return_model(model_folder_reg + 'obsNew_2.tar', [2688, 512], 4, has_med=True, task="regression")]
    models[5] = [return_model(model_folder + 'obsNew_3.tar', [2432, 256], 5),
                 return_model(model_folder_reg + 'obsNew_3.tar', [2688, 512], 4, has_med=True, task="regression")]
    models[6] = [return_model(model_folder + 'obsNew_4.tar', [2688, 512], 4, has_med=True),
                 return_model(model_folder_reg + 'obsNew_4.tar', [2688, 512], 4, has_med=True, task="regression")]

    return models


def extract_ehr_history(prrocessed_data, age_in_month):
    m = prrocessed_data['medications']
    m['Type'] = 'Medication'
    o = prrocessed_data['observations']
    o['Type'] = 'Observation'
    c = prrocessed_data['conditions']
    c['Type'] = 'Condition'
    b = prrocessed_data['bmi']
    b['Type'] = 'BMI'

    out_df = pd.concat([m, c], ignore_index=True)  # , b, , o
    out_df.sort_values(by=['age'], inplace=True)
    out_df = out_df[out_df['age'] >= age_in_month - 12]
    out_df = out_df[out_df['feat_dict'] > 0]
    out_df['age'] = out_df['age'].astype(int)
    out_df.rename(columns={'display': 'Title', 'age': 'Age (months)', 'code': 'Code'}, inplace=True)

    out_df = out_df[['Title']]  # , 'Code', 'feat_dict', , 'value', 'unit'

    out_str = ""
    for i in out_df['Title'].tolist():
        out_str += "<li>" + html.escape(str(i)) + "</li>"  # display text comes from the patient record
    out_str = "<ul>" + out_str + "</ul>"
    return {"moc_data": out_str}


def extract_anthropometric_data(data, smax):
    observation_df = data['bmi']

    observation_df['age'] = observation_df['age'].round(0)
    observation_df['value'] = observation_df['value'].round(1)

    observation_df.sort_values(by=['age'], inplace=True)

    bmi = observation_df[observation_df['code'] == '39156-5'][['age', 'value']]
    bmi['show'] = False
    # for i in range(0, smax * 12, 6):
    #    if i not in bmi['age'].values:
    #        bmi = pd.concat([bmi, pd.DataFrame([{'age': i, 'value': None, 'show': True}])], ignore_index=True)
    #    else:
    #        bmi.loc[bmi['age'] == i, 'show'] = True
    bmi = bmi.sort_values(by=['age'])
    # bmi.interpolate(method='linear', limit_area='inside', inplace=True)
    # bmi = bmi[bmi['show'] == True]
    bmi['value'].replace({None: 'No Data'}, inplace=True)
    bmi = bmi.replace({np.nan: None})

    return {"bmi_x": bmi["age"].to_list() + [smax * 12], "bmi_y": bmi["value"].to_list() + [None], 'smax': smax * 12}


########################################################################################################################

def encXY(data):
    enc = data['enc']
    enc_len = pd.DataFrame(enc[enc['value'] != '0'].groupby('person_id').size().reset_index(name='counts'))
    demo = data['demo']

    enc_feat = enc['feat_dict'].values
    enc_eth = demo['Eth_dict'].values
    enc_race = demo['Race_dict'].values
    enc_sex = demo['Sex_dict'].values
    enc_payer = demo['Payer_dict'].values
    enc_coi = demo['COI_dict'].values
    enc_len = enc_len['counts'].values

    enc_age = enc['age_dict'].values

    ids_len = len(pd.unique(enc['person_id']))
    # Reshape to 3-D
    enc_feat = torch.tensor(enc_feat)
    enc_feat = torch.reshape(enc_feat, (ids_len, -1))
    enc_feat = enc_feat.type(torch.LongTensor)

    enc_len = torch.tensor(enc_len)
    enc_len = enc_len.type(torch.LongTensor)

    enc_age = torch.tensor(enc_age)
    enc_age = torch.reshape(enc_age, (ids_len, -1))
    enc_age = enc_age.type(torch.LongTensor)

    enc_eth = torch.tensor(enc_eth)
    enc_eth = enc_eth.unsqueeze(1)
    enc_race = torch.tensor(enc_race)
    enc_race = enc_race.unsqueeze(1)
    enc_sex = torch.tensor(enc_sex)
    enc_sex = enc_sex.unsqueeze(1)
    enc_payer = torch.tensor(enc_payer)
    enc_payer = enc_payer.unsqueeze(1)
    enc_coi = torch.tensor(enc_coi)
    enc_coi = enc_coi.unsqueeze(1)

    enc_demo = torch.cat((enc_eth, enc_race), 1)
    enc_demo = torch.cat((enc_demo, enc_sex), 1)
    enc_demo = torch.cat((enc_demo, enc_payer), 1)
    enc_demo = torch.cat((enc_demo, enc_coi), 1)
    enc_demo = enc_demo.type(torch.LongTensor)

    return enc_feat, enc_len, enc_age, enc_demo


def decXY(data):
    dec = data['dec']

    if dec.empty:
        # Age-2 observation window: no yearly decoder windows (model expects 0 of them).
        ids_len = len(pd.unique(data['demo']['person_id']))
        return torch.zeros((ids_len, 0, 1), dtype=torch.long), torch.ones((ids_len, 1))

    dec = dec.fillna(0)
    dec = dec.apply(pd.to_numeric)
    del dec['age_dict']

    dec_feat = dec.iloc[:, 2:].values

    ids_len = len(pd.unique(dec['person_id']))

    mask = np.ones((dec_feat.shape[0],))
    # mask = mask['value'].values

    # Reshape to 3-D
    dec_feat = torch.tensor(dec_feat)
    dec_feat = torch.reshape(dec_feat, (
        ids_len, int(dec_feat.shape[0] / ids_len), dec_feat.shape[1]))  # Hamed Change 8 to dec_feat.shape[0]

    mask = torch.tensor(mask)
    mask = torch.reshape(mask, (ids_len, -1))

    return dec_feat, mask


def inference(data, net, obsrv_max, obs=1, return_list=False, return_bmi=False):
    net.eval()

    enc_feat, enc_len, enc_age, enc_demo = encXY(data)
    dec_feat, mask = decXY(data)

    pred_mask = np.ones((mask.shape[0], mask.shape[1]))  # Hamed Change zeros to ones

    if obs > 0:
        pred_mask[:, 0:obs] = mask[:, 0:obs]  # mask right
    pred_mask = torch.tensor(pred_mask)
    pred_mask = pred_mask.type(torch.DoubleTensor)
    # dec_feat

    pred_mask_feat = pred_mask.unsqueeze(2)
    pred_mask_feat = pred_mask_feat.repeat(1, 1, dec_feat.shape[2])
    pred_mask_feat = pred_mask_feat.type(torch.DoubleTensor)

    dec_feat_pred = dec_feat * pred_mask_feat
    if obs > 0:
        obs_idx = pred_mask[:, obs - 1]  # take last entry before prediction window
        obs_idx = torch.nonzero(obs_idx > 0)
        obs_idx = obs_idx.squeeze()
        dec_feat_pred = dec_feat_pred[obs_idx]
        enc_feat, enc_len, enc_age, enc_demo = enc_feat[obs_idx], enc_len[obs_idx], enc_age[obs_idx], enc_demo[obs_idx]

    # Regression models share one architecture: the decoder always takes 4 yearly rows (years 3-6).
    # Years after the child's current age are zero-padded (per the original author).
    # 1664 = encoder state (512) + attention (512) + demographics (5 * 128); each yearly row adds 256.
    expected_rows = (net.linear_size[0] - 1664) // 256
    if net.task == "regression" and dec_feat_pred.shape[1] < expected_rows:
        pad = torch.zeros((dec_feat_pred.shape[0], expected_rows - dec_feat_pred.shape[1], dec_feat_pred.shape[2]),
                          dtype=dec_feat_pred.dtype)
        dec_feat_pred = torch.cat((dec_feat_pred, pad), dim=1)

    output, prob, disc_input, logits = net(False, False, enc_feat, enc_len, enc_age, enc_demo, dec_feat_pred)
    ########################################################################
    
    # Return numeric BMI predictions from the regression model.
    if return_bmi:
        if net.task != "regression":
            raise ValueError("Expected a regression model")

        bmi_points = []

        # Match the existing three-year prediction horizon.
        for i in range(len(prob) - 1):
            value = float(
                prob[i][:, 1].detach().cpu().reshape(-1)[0].item()
            )

            if math.isfinite(value):
                bmi_points.append({
                    "x": obsrv_max + i + 1,
                    "y": value
                })

        return bmi_points

    output_class_list = []
    output_prob_list = []
    output_time_list = []
    output_pct_list = []  # numeric copy of the probabilities, for the UI sentence (UI-014)
    for i in range(0, len(prob) - 1):  # time
        # Saturated head (see MAX_PLAUSIBLE_LOGIT): its 0% / 100% doesn't depend on the child, so don't show it.
        # logits: raw head outputs, shape (patients, time, 1).
        if abs(float(logits[0, i, 0].detach())) > MAX_PLAUSIBLE_LOGIT:
            output_class_list.append('Not available')
            output_prob_list.append('Not available')
            output_time_list.append(obsrv_max + i + 1)
            output_pct_list.append(None)
            continue
        if output[i].data.cpu().numpy()[0] == 0:  ## 0 is for the first patient
            output_class_list.append('No')
        else:
            output_class_list.append('Yes')

        chance = format(round(prob[i][:, 1].data.cpu().numpy()[0] * 100, 0))
        if float(chance) >= 15:
            output_prob_list.append(
                '<div class="w3-container w3-blue w3-round-large" style="width:{}%;padding: 2px; margin: 1px;">{}%</div>'.format(
                    chance, chance))
        else:
            # UI-026/027: a short bar can't hold its label, so put the label (dark text) next to the bar.
            output_prob_list.append(
                '<div style="display:flex;align-items:center;gap:6px;margin:1px;">'
                '<div class="w3-blue w3-round-large" style="width:{}%;min-width:4px;height:24px;"></div>'
                '<span style="color:#1B2A38;">{}%</span></div>'.format(chance, chance))
        # output_prob_list.append(round(prob[i][:, 1].data.cpu().numpy()[0], 2)*100)
        output_time_list.append(obsrv_max + i + 1)
        output_pct_list.append(float(prob[i][:, 1].data.cpu().numpy()[0]) * 100)
    ########################################################################
    # for i in range(0, len(prob) - 1):  # time
    #     print(prob[i][:, 1].data.cpu().numpy())[0]  # prob of class 1 (obesity) ---- [0] is for the first patient
    ########################################################################

    tbl_config = """
    <table border="1" class="dataframe" style="width: 100%">
    <colgroup>
       <col span="1" style="width: 10px;">
       <col span="1">
    </colgroup>

    """
    if return_list:
        return output_time_list, output_prob_list
    else:
        preds = pd.DataFrame({'Age (yrs)': output_time_list, 'Probability of Obesity': output_prob_list}).to_html(
            index=False, justify='left', escape=False).replace('<table border="1" class="dataframe">',
                                                               tbl_config)  # , 'Obesity': output_class_list
        return {'preds': preds,
                'probs': [{'age': a, 'percent': round(p, 1)} for a, p in zip(output_time_list, output_pct_list)
                          if p is not None]}
