/* Healthy lifestyle resources.
   UI-019: each resource shows its name first, then its type.
   UI-020: every resource gets the same actions (Open, Add to AVS).
   "Add to AVS" is a LOCAL PROTOTYPE: it only marks the resource on this page.
   Nothing is written to Epic or to the after-visit summary.

   To add or change a resource, edit RESOURCES below. Use url: null when a
   language version doesn't exist yet; the page shows "Link needed" for it. */

const RESOURCES = [
    // Healthy Eating
    {
        category: "Healthy Eating", title: "Healthy Recipes", type: "Video playlist",
        url: { en: "https://www.youtube.com/playlist?list=PLIkgAHHJ_KGh5lSIjzO1UJdZBEfbMZC2V", es: null }
    },
    {
        category: "Healthy Eating", title: "Nutrition Tips", type: "Website",
        url: {
            en: "https://healthychildren.org/English/healthy-living/nutrition/Pages/default.aspx",
            es: "https://healthychildren.org/spanish/healthy-living/nutrition/paginas/default.aspx"
        }
    },
    {
        category: "Healthy Eating", title: "Healthy Kitchen", type: "Handout (PDF)",
        url: {
            en: "assets/Healthy%20Kitchen%20FINAL%2010.12.21.pdf",
            es: "assets/spanish/Healthy%20Kitchen%20FINAL%20SPANISH%2010.12.21.pdf"
        }
    },
    {
        category: "Healthy Eating", title: "MyPlate", type: "Handout (PDF)",
        url: {
            en: "assets/J9046_Healthy_Plate_Tearpads_PRINT-FIN.pdf",
            es: "assets/spanish/J9043_Spanish_Healthy_Plate_Tearpad-FIN-1.pdf"
        }
    },

    // Mood and Behavior
    {
        category: "Mood and Behavior", title: "Your Child’s Sleep", type: "Website",
        url: {
            en: "https://kidshealth.org/en/parents/general/sleep",
            es: "https://kidshealth.org/es/parents/general/sleep"
        }
    },
    {
        category: "Mood and Behavior", title: "Your Child’s Feelings", type: "Website",
        url: {
            en: "https://kidshealth.org/en/kids/feeling/",
            es: "https://kidshealth.org/es/kids/feeling/"
        }
    },
    {
        category: "Mood and Behavior", title: "Mealtime Problems", type: "Handout (PDF)",
        url: {
            en: "assets/Mealtime%20Problems%20English%204.1.22.pdf",
            es: "assets/spanish/Mealtime%20Problems%20Spanish%204.1.22.pdf"
        }
    },

    // Being Active
    {
        category: "Being Active", title: "Fitness Videos for Your Child", type: "Video playlist",
        url: { en: "https://www.youtube.com/playlist?list=PLuYahBGAEaoe-_nkeg1t7QwPTDi5wv9tT", es: null }
    },
    {
        category: "Being Active", title: "Helping Your Child Stay Fit", type: "Website",
        // Nov 19: the old links redirected (EN -> parents' topic center, ES -> a teen page that didn't
        // match). Both now point at the parents' Nutrition & Fitness topic center and its official
        // Spanish version (the one KidsHealth lists for the English page).
        url: {
            en: "https://kidshealth.org/en/parents/center/fitness-nutrition-center.html",
            es: "https://kidshealth.org/es/parents/center/fitness-nutrition-center.html"
        }
    },
    {
        category: "Being Active", title: "Strength and Movement Activities to Try at Home", type: "Handout (PDF)",
        url: {
            en: "assets/J8901_Enterprise_App_Dashboard_Exercise_Handout_Rebrand_V1.pdf",
            es: "assets/spanish/J8946_Enterprise_Spanish_App_Dashboard_Exercise_Handout-FINAL_5.24.22.pdf"
        }
    },

    // Community Resources
    // The old page linked both of these to the fitness YouTube playlist (placeholders).
    // Real, approved links still need to be added.
    {
        category: "Community Resources", title: "Women, Infants, and Children (WIC) Program", type: "Website",
        url: { en: null, es: null }
    },
    {
        category: "Community Resources", title: "211", type: "Website",
        url: { en: null, es: null }
    }
];

const LANGUAGE_NAMES = { en: "English", es: "Spanish" };

// Language currently shown. Changed by the English/Spanish toggle (UI-021).
let resourceLanguage = "en";

// Resources marked for the AVS on this page (prototype only).
const avsSelection = new Set();

function resourceKey(resource, lang) {
    return resource.category + "|" + resource.title + "|" + lang;
}

function makeLink(text, href, ariaLabel) {
    const a = document.createElement("a");
    a.className = "resource-btn";
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = text;
    if (ariaLabel) a.setAttribute("aria-label", ariaLabel);
    return a;
}

function renderResources() {
    document.querySelectorAll(".resource-items").forEach(function (list) {
        const category = list.dataset.category;
        list.innerHTML = "";

        RESOURCES.filter(function (r) { return r.category === category; })
            .forEach(function (resource) {
                const lang = resourceLanguage;
                const url = resource.url[lang];
                const otherLang = lang === "en" ? "es" : "en";
                const otherUrl = resource.url[otherLang];

                const li = document.createElement("li");
                li.className = "resource-item";

                // UI-019: name first, then type
                const title = document.createElement("div");
                title.className = "resource-title";
                title.textContent = resource.title;

                const type = document.createElement("span");
                type.className = "resource-type";
                type.textContent = resource.type;
                title.appendChild(type);
                li.appendChild(title);

                // UI-020: the same actions for every resource
                const actions = document.createElement("div");
                actions.className = "resource-actions";

                if (url) {
                    actions.appendChild(makeLink("Open", url,
                        "Open " + resource.title + " (" + LANGUAGE_NAMES[lang] + ")"));

                    const key = resourceKey(resource, lang);
                    const avs = document.createElement("button");
                    avs.type = "button";
                    avs.className = "resource-btn avs-btn";
                    const selected = avsSelection.has(key);
                    avs.setAttribute("aria-pressed", selected ? "true" : "false");
                    avs.textContent = selected ? "✓ Added to AVS" : "Add to AVS";
                    avs.addEventListener("click", function () {
                        if (avsSelection.has(key)) avsSelection.delete(key);
                        else avsSelection.add(key);
                        renderResources();
                        updateAvsSummary();
                    });
                    actions.appendChild(avs);
                } else {
                    // UI-021: say clearly why there is no Open button
                    const missing = document.createElement("span");
                    missing.className = "link-needed";
                    missing.textContent = otherUrl
                        ? "No " + LANGUAGE_NAMES[lang] + " version yet"
                        : "Link needed";
                    actions.appendChild(missing);
                }

                // The language toggle handles switching, so the other language is only offered
                // as a fallback when this resource has no version in the selected language.
                if (!url && otherUrl) {
                    const alt = makeLink(LANGUAGE_NAMES[otherLang] + " version", otherUrl,
                        "Open " + resource.title + " in " + LANGUAGE_NAMES[otherLang]);
                    alt.classList.add("resource-alt");
                    actions.appendChild(alt);
                }

                li.appendChild(actions);
                list.appendChild(li);
            });
    });
}

function updateAvsSummary() {
    const el = document.getElementById("avs-selection");
    if (!el) return;
    const n = avsSelection.size;
    if (n === 0) {
        el.textContent = "No resources marked for the after-visit summary.";
        return;
    }
    // Count per language, e.g. "(2 English, 1 Spanish)"
    const perLang = {};
    avsSelection.forEach(function (key) {
        const lang = key.split("|").pop();
        perLang[lang] = (perLang[lang] || 0) + 1;
    });
    const parts = Object.keys(LANGUAGE_NAMES)
        .filter(function (lang) { return perLang[lang]; })
        .map(function (lang) { return perLang[lang] + " " + LANGUAGE_NAMES[lang]; });
    el.textContent = n + (n === 1 ? " resource" : " resources") +
        " marked for the after-visit summary (" + parts.join(", ") + ").";
}

/* UI-021: English/Spanish toggle */
function setResourceLanguage(lang) {
    if (!LANGUAGE_NAMES[lang]) return;
    resourceLanguage = lang;
    document.querySelectorAll(".lang-btn").forEach(function (btn) {
        btn.setAttribute("aria-pressed", btn.dataset.lang === lang ? "true" : "false");
    });
    // Tag each category header (e.g. "Healthy Eating  Spanish") when not in English,
    // so it's obvious the links below have switched language.
    document.querySelectorAll(".resource-toggle").forEach(function (toggle) {
        let tag = toggle.querySelector(".lang-tag");
        if (lang === "en") {
            if (tag) tag.remove();
            return;
        }
        if (!tag) {
            tag = document.createElement("span");
            tag.className = "lang-tag";
            const plusMinus = toggle.querySelector(".plus-minus");
            toggle.insertBefore(tag, plusMinus);
        }
        tag.textContent = LANGUAGE_NAMES[lang];
    });
    renderResources();
}

document.addEventListener("DOMContentLoaded", function () {
    document.querySelectorAll(".lang-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
            setResourceLanguage(btn.dataset.lang);
        });
    });
    renderResources();
    updateAvsSummary();
});
