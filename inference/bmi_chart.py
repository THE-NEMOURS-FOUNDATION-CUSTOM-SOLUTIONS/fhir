from matplotlib.figure import Figure
import pandas as pd
from flask import Flask, jsonify
import io
#used for ui-007
import math
import base64

from config import config


def plot_bmi_percentiles(age_list,bmi_list, sex):
    age_range = [2,10]#[min(age_list)-1, max(age_list)+1]
    if config["DEBUG"]:
        bmi_data = pd.read_csv("./data/bmip.csv")
    else:
        bmi_data = pd.read_csv("/var/www/nemours-fhir-obesity/inference/data/bmip.csv")

    # Filter data based on the provided age range and sex
    bmi_data['Age'] = bmi_data['Agemos'] / 12
    filtered_data = bmi_data[(bmi_data['Age'] >= age_range[0]) &
                             (bmi_data['Age'] <= age_range[1]) &
                             (bmi_data['Sex'] == sex)]

    if filtered_data.empty:
        print("No data available for the given age range and sex.")
        return

    # Plotting. A standalone Figure, not pyplot: pyplot keeps every figure open (two per request were
    # never closed) and shares one "current figure" between the server's request threads; its default
    # Tk window backend also fails off the main thread.
    fig = Figure(facecolor='#FEF9EF')
    ax = fig.subplots()

    # Define the percentiles to plot
    percentiles = ['P5', 'P10', 'P25', 'P50', 'P75', 'P85', 'P90', 'P95', 'P97']
    for percentile in percentiles:
        ax.plot(filtered_data['Age'], filtered_data[percentile], label=percentile)

        x_last = age_range[1]
        y_last = filtered_data[percentile].iloc[-1]
        ax.annotate(percentile[1:]+"%", xy=(x_last, y_last), xytext=(x_last+0.1, y_last-0.15),
                    fontsize=10, color='black', ha='left')

    # Plot all BMI data points
    ax.plot(age_list, bmi_list, 'o', color='#0D3F6B', markersize=10, alpha=0.75)

    # Highlight the last three points in red
    if len(age_list) >= 3:
        ax.plot(age_list[-3:], bmi_list[-3:], 'o', color='red', markersize=10, alpha=0.75)
    ax.set_xlabel('Age')
    ax.set_ylabel('BMI')
    ax.set_ylim(12, 26)
    ax.set_xlim(age_range[0], age_range[1])
    ax.grid(True)
    buf = io.BytesIO()
    fig.savefig(buf, format='png', bbox_inches='tight')
    buf.seek(0)
    image_base64 = base64.b64encode(buf.getvalue()).decode('utf8')
    return image_base64

#for ui-007 for values on graphs
def percentile_to_bmi(age_years, percentile, sex):
    """
    Convert a BMI-for-age percentile to BMI (kg/m2) with the CDC L/M/S values in data/bmip.csv.
    sex follows the CDC file: 1 = male, 2 = female.
    """
    from scipy.stats import norm

    path = "./data/bmip.csv" if config["DEBUG"] else "/var/www/nemours-fhir-obesity/inference/data/bmip.csv"
    lms = pd.read_csv(path)
    lms = lms[lms["Sex"] == sex]
    row = lms.iloc[(lms["Agemos"] - age_years * 12.0).abs().argmin()]
    # Keep away from 0 and 100, where the z-score is infinite.
    z = norm.ppf(min(max(float(percentile), 0.1), 99.9) / 100.0)
    L, M, S = float(row["L"]), float(row["M"]), float(row["S"])
    if abs(L) < 1e-9:
        return M * math.exp(S * z)
    return M * (1.0 + L * S * z) ** (1.0 / L)


def get_interactive_bmi_data(age_list, bmi_list, sex, predicted=None):
    """
    Return numeric BMI reference curves and recorded
    BMI measurements for an interactive frontend chart.
    """

    if config["DEBUG"]:
        path = "./data/bmip.csv"
    else:
        path = "/var/www/nemours-fhir-obesity/inference/data/bmip.csv"

    bmi_data = pd.read_csv(path)
    bmi_data["Age"] = bmi_data["Agemos"] / 12.0

    bmi_data = bmi_data[
        (bmi_data["Sex"] == sex) &
        (bmi_data["Age"] >= 2) &
        (bmi_data["Age"] <= 10)
    ].sort_values("Age")

    percentiles = [
        "P5", "P10", "P25", "P50", "P75",
        "P85", "P90", "P95", "P97"
    ]

    curves = {}

    for percentile in percentiles:
        curves[percentile] = [
            {"x": float(age), "y": float(value)}
            for age, value in zip(
                bmi_data["Age"],
                bmi_data[percentile]
            )
            if pd.notna(age) and pd.notna(value)
        ]

    observed = []

    for age, bmi in zip(age_list, bmi_list):
        try:
            x = float(age)
            y = float(bmi)
        except (TypeError, ValueError):
            continue

        if math.isfinite(x) and math.isfinite(y):
            observed.append({"x": x, "y": y})

    return {
        "percentiles": curves,
        "observed": observed,
        "predicted": predicted or []
    }


if __name__ == '__main__':
    al = [2.75, 4.1, 5, 6, 7]
    bmil = [14.5, 16.1, 17.3, 19, 21.5]
    print(plot_bmi_percentiles(al, bmil, sex=1))
