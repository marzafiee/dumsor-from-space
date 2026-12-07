<div align="center">

# Dumsor from Space

### Do heavy rain and heat stress dim Ghana's regional capitals at night?

*Rain dims what the satellite sees. But in Accra, where outages were measured on the ground, the 1:30 AM image missed them.*

<br>

[![Website](https://img.shields.io/badge/Website-live-2ea44f?style=for-the-badge)](https://marzafiee.github.io/dumsor-from-space/)
[![Notebook](https://img.shields.io/badge/Notebook-Jupyter-F37626?style=for-the-badge&logo=jupyter&logoColor=white)](notebooks/dumsor_from_space.ipynb)

![Python](https://img.shields.io/badge/Python-3.10%2B-3776AB?logo=python&logoColor=white)
![pandas](https://img.shields.io/badge/pandas-150458?logo=pandas&logoColor=white)
![scikit-learn](https://img.shields.io/badge/scikit--learn-F7931E?logo=scikitlearn&logoColor=white)
![statsmodels](https://img.shields.io/badge/statsmodels-OLS-4051B5)
![Earth Engine](https://img.shields.io/badge/Google_Earth_Engine-4285F4?logo=google&logoColor=white)
![NASA](https://img.shields.io/badge/NASA-Black_Marble_%2B_POWER-0B3D91?logo=nasa&logoColor=white)
![Data licence](https://img.shields.io/badge/GridWatch_data-CC_BY--NC_4.0-lightgrey)

**Eyra Inez Anne-Marie Agbenu**

<br>

<img src="reports/figures/fig11_event_study.png" alt="Event study: night light dips the night after heavy rain and recovers within two to three days" width="85%">

<sub>The night after a heavy-rain day is dimmer than the city's recent normal, and the dip fades within two to three days.</sub>

</div>

---

> [!TIP]
> **New to this topic?** Start with the website's [project in plain words](https://marzafiee.github.io/dumsor-from-space/#plain). It explains the whole project without statistics, and every hard term is explained in [Hard ideas, explained](https://marzafiee.github.io/dumsor-from-space/#glossary).

<details open>
<summary><b>Table of contents</b></summary>

- [In short](#in-short)
- [Why it matters](#why-it-matters)
- [Question, hypotheses and tests](#question-hypotheses-and-tests)
- [Data](#data)
- [Method](#method)
- [Results](#results)
- [Limitations](#limitations)
- [Reproduce](#reproduce)
- [Repository layout](#repository-layout)
- [AI use](#ai-use)
- [Acknowledgements and licences](#acknowledgements-and-licences)

</details>

## In short

I followed Ghana's 16 regional capitals for **881 nights** (July 2022 to December 2024) with NASA's Black Marble night lights and NASA POWER weather, and checked the result against nLine GridWatch outage sensors in Accra.

<div align="center">

| Heavy rain | Heat stress | Prediction | Outage check (Accra) |
|:---:|:---:|:---:|:---:|
| **−15.9** points next night | **No effect** | **−0.68** MAE vs baseline | **+0.26** Spearman |
| 95% CI −21.6 to −10.2 | +3.9 (p = 0.13), −4.3 (p = 0.12) | small, but CI excludes 0 | brighter, not dimmer |

</div>

- **Heavy rain is followed by a short dip in night light.** The night after a heavy-rain day is **15.9 points dimmer** than the city's own recent normal (95% CI −21.6 to −10.2), holding city, month and cloud cover fixed. The dip grows with the amount of rain, gets *stronger* on cleaner nights, and is gone two to three days later. It is clearest inland and in the north.
- **Heat stress shows nothing.** Both heat effects cross zero and point in opposite directions.
- **Weather helps prediction a little.** On the unseen year 2024, the best model (a random forest) misses by 24.64 points on average, against 25.32 for a simple city × month baseline. The gain is small but its bootstrap interval excludes zero; R² stays under 0.1.
- **The satellite is not an outage meter.** In Accra, more GridWatch outage hours went with slightly *brighter* nights (Spearman +0.26, 215 nights). In spring 2024, outage hours were 2.7 times those of spring 2023, yet Accra was 3.6% brighter.

> [!IMPORTANT]
> All effects are associations from observational data, not proof of cause.

## Why it matters

Ghana's 2024 power crisis (*dumsor*) brought back rotating load shedding. There is no public, nightly outage record by town, and night-time satellite images are free, daily and cover every town, so they are a tempting substitute. Earlier work shows satellites can see large blackouts (Román et al., 2019) and that night-light flicker tracks supply problems in Ghana (Min, 2019). But a night-time image only sees one moment, and only outages still in progress at about 1:30 AM (Shah et al., 2022). This project tests whether everyday weather leaves a dimming signature across all 16 regional capitals, and whether that signature is really outages.

## Question, hypotheses and tests

**Question.** Do heavy-rain and heat-stress days dim Ghana's regional capitals on the next clear nights, beyond what each city's own recent normal and the season predict?

| | Hypothesis | Mechanism |
|---|---|---|
| **H1** | Heavy rain the day before dims a city's next clear night | Storms bring down lines, flood substations and trip feeders, and feeders are switched off for safety |
| **H2** | Heat stress the day before dims a city's next clear night | Hot, humid days push up cooling demand, and an overloaded grid sheds load |
| **H0** | Neither | Dips are noise, cloud remnants or season |

**Unit:** one capital on one night (16 × 881 = 14,096 rows). **Target:** `anomaly_clip`, tonight's clear-sky radiance as a % difference from the median of that city's previous 30 clear nights, capped at ±100.

The tests were written down before modelling (F1 to F4), and the notebook scores them from its own results:

| Test | Result | Evidence |
|---|---|---|
| **F1 Direction:** heavy rain dims the next night | Supported, as a satellite signal | −15.9 [−21.6, −10.2], errors clustered by city; two-way clustering −24.1 to −7.8 |
| **F2 Placebo:** rain *tomorrow* does not dim tonight | Mixed: passes with controls, fails without | OLS −3.5 [−7.8, +0.7]; simple difference −7.6 [−11.6, −3.5] |
| **F3 Prediction:** weather improves 2024 forecasts | Supported, but the gain is small | Random forest beats the baseline by 0.68 MAE [−1.34, −0.13] and its no-weather twin by 0.43 [−0.78, −0.08] (paired week-block bootstrap); MLR and KNN show no gain |
| **F4 Ground truth:** Accra outages show as dimming | Contradicted in Accra | Spearman +0.26 [+0.13, +0.38] (215 nights) |
| **H2** Heat stress dims the next night | Not supported | +3.9 (p = 0.13) and −4.3 (p = 0.12); no dose-response |

## Data

| Source | Role | Resolution | Access and licence |
|---|---|---|---|
| **NASA Black Marble VNP46A2**, Collection 2 (Román et al., 2018) | Outcome: nightly radiance at about 01:30, corrected for moonlight and viewing angle, *not* gap-filled | ~460 m pixels, daily | Google Earth Engine `NASA/VIIRS/002/VNP46A2`; NASA open data |
| **NASA POWER** via PyClimExtract | Features: daily rain, temperature and humidity (heat index computed with the NWS method) | ~50 km grid, daily | Cached as CSV; free with acknowledgement |
| **nLine GridWatch** | Validation: daily outage hours per customer (SAIDI) for Accra districts, plus optional outage events | Daily, Jul 2022 to Aug 2024 | Dashboard download; CC BY-NC 4.0 |

**Linkage.** Each capital is a 10 km circle; radiance is the mean of its clear, good-quality land pixels. Weather is the POWER cell containing the city centre. The image dated D is taken at about 01:30 on day D, before most of that day's weather, so night D only uses weather from **day D−1 and earlier**. GridWatch days are in GMT, which is Ghana's time zone all year. The notebook's linkage audit reports matching keys, unmatched names, duplicates, missing dates (34 dates in 6 runs with no image for any city) and join nulls (none).

## Method

```
Black Marble (01:30) + NASA POWER -> city-night table -> clear-night anomaly vs past 30 clear nights
-> past-only weather features -> EDA and sanity checks -> OLS with placebo, event study and clustered errors
-> 2024 prediction test (baseline, MLR, KNN, random forest) -> GridWatch ground truth -> verdict
```

Key decisions, each explained in the notebook:

- **No look-ahead anywhere.** Baselines use only earlier clear nights; rain and heat thresholds, scalers and KNN's *k* are fitted on 2022 to 2023 only; 2024 is touched once, for the final test. Six automated leakage checks run in the notebook.
- **Per-city thresholds.** Heavy rain is a city's top 10% of days (at least 1 mm): 9.3 mm in Wa to 15.0 mm in Sefwi Wiawso. Heat stress is the top 10% of heat-index days: 29.1 °C (Sefwi Wiawso) to 33.3 °C (Bolgatanga).
- **Inference before prediction.** Simple differences with bootstrap CIs, then OLS with city and month fixed effects and cloud share, errors clustered by city, by night and both ways; a placebo (rain on the day *after*); an event study from two days after to five days before; cloud cut-offs, a humidity control and a "bright 11" subset.
- **Prediction.** A no-climate, time-respecting baseline (city × month mean), MLR, KNN (with *k* chosen by `TimeSeriesSplit`) and a random forest, each compared with its own no-weather twin. MAE differences get paired, week-block bootstrap CIs.
- **Ground truth.** GridWatch SAIDI against Accra's nightly anomaly (same day and previous day), monthly, by season, by hour of day (not run: the events export failed), and with 2.5 km circles around each district.

## Results

| Model (2024 test year) | MAE, all 16 | MAE, bright 11 | R² |
|---|---|---|---|
| Baseline (city × month) | 25.32 | 21.58 | 0.03 |
| MLR, no weather | 25.61 | | |
| MLR | 25.84 | | |
| KNN (*k* = 200) | 25.12 | | |
| Random forest, no weather | 25.07 | | |
| **Random forest** | **24.64** | **20.86** | **0.08** |

**Where it fails.** The worst misses are all nights much *brighter* than predicted, mostly in the five faint capitals and in the northern rainy season. The concrete failure: Damongo, 28 August 2024, predicted −14.8%, actual +98.2%. Average error roughly doubles from Sunyani (17.3) to Damongo (37.8).

<div align="center">

| Weather effects | Model scoreboard |
|:---:|:---:|
| <img src="reports/figures/fig10_ols_effects.png" alt="Weather effects with 95% intervals" width="100%"> | <img src="reports/figures/fig12_scoreboard_bootstrap.png" alt="Model scoreboard and paired bootstrap" width="100%"> |
| **Dose-response** | **GridWatch vs night light (Accra)** |
| <img src="reports/figures/fig06_dose_response.png" alt="Dimming grows with rain amount" width="100%"> | <img src="reports/figures/fig18_gridwatch_monthly.png" alt="Monthly GridWatch outage hours against Accra night light" width="100%"> |

</div>

<details>
<summary><b>More figures</b></summary>

| | |
|:---:|:---:|
| <img src="reports/figures/fig09_city_effects.png" alt="Rain effect by city" width="100%"> | <img src="reports/figures/fig05_selection_clear_nights.png" alt="Share of clear nights after heavy rain" width="100%"> |
| <img src="reports/figures/fig14_errors_city_month.png" alt="Prediction error by city and month" width="100%"> | <img src="reports/figures/fig16_failure_case.png" alt="Worst prediction: Damongo, 28 August 2024" width="100%"> |

All figures are in [`reports/figures/`](reports/figures/) and explained in the notebook.

</details>

## Limitations

- **One overpass at about 01:30.** Evening outages that end before the pass are invisible.
- **Coarse, daily weather** from a ~50 km grid smooths out local storms and misses the afternoon heat peak.
- **Selection by cloud.** Only 13.6% of nights after heavy rain are clear, against 40.5% of other nights, so the storms I can see may be the lighter ones.
- **Ground truth only in Accra, only to August 2024**, and there it contradicted the outage reading. The inland and northern dip cannot be validated.
- **No outage-event data.** The GridWatch outage-events export failed on nLine's side, so the hour-of-day check (do outages in progress at 01:30 show up?) was not tested. Only daily SAIDI was used.
- **Faint towns** (about 1 nW) are mostly noise. Every result is also reported for the brighter 11.
- **Observational design:** the rain dip is an association with controls, not proof that it comes from outages rather than the atmosphere.

**Risks if a decision-maker used this directly:** missed outages read as "supply was fine", false alarms in faint towns, the least reliable estimates for the smallest and poorest towns, and political misuse of town rankings (Min, 2019). The notebook explains how the project limits each one. It publishes no rankings of towns, districts or utilities.

## Reproduce

<details>
<summary><b>Step-by-step setup</b></summary>

Requires Python 3.10 or newer.

```bash
git clone https://github.com/marzafiee/dumsor-from-space.git
cd dumsor-from-space
python -m venv .venv
.venv\Scripts\activate            # Windows (macOS/Linux: source .venv/bin/activate)
pip install -r requirements.txt
python -m ipykernel install --user --name dumsor --display-name "Python (dumsor)"
jupyter lab notebooks/dumsor_from_space.ipynb
```

Then **Kernel → Restart Kernel and Run All Cells**. The notebook runs from the cached CSVs in `data/raw/` in a few minutes and rebuilds `data/processed/`, `reports/figures/`, `reports/tables/` and the website data in `docs/`.

Downloads only run if you switch them on in the setup cell:

| Switch | What it does | Needs |
|---|---|---|
| `REFRESH_NTL = True` | Re-downloads the city night lights | An Earth Engine account and `earthengine-api` |
| `REFRESH_WEATHER = True` | Re-downloads NASA POWER weather | `PyClimExtract` |
| `REFRESH_DISTRICT_NTL = True` | Downloads 2.5 km circles around the GridWatch districts | An Earth Engine account |

The site can also be rebuilt on its own with `python scripts/export_site.py`.

</details>

## Repository layout

<details>
<summary><b>Folder tree</b></summary>

```
dumsor-from-space/
├── notebooks/
│   ├── dumsor_from_space.ipynb   the analysis, top to bottom
│   └── dev/                      earlier step-by-step notebooks, kept for history
├── src/dumsor.py                 every rule written once: features, baselines, models, checks
├── scripts/export_site.py        writes docs/data.js and docs/results.js from reports/tables
├── config/                       cities, Ghana outline, GridWatch district centres
├── data/
│   ├── raw/ntl_gee/              Black Marble city circles, one CSV per month
│   ├── raw/nasa_power/           NASA POWER weather cache
│   ├── raw/gridwatch/            GridWatch downloads (never copied to docs/)
│   ├── raw/ntl_gee_districts/    optional district circles
│   └── processed/                rebuilt by the notebook
├── reports/figures/, tables/     every chart and result table, rebuilt by the notebook
├── docs/                         the website, served by GitHub Pages
├── MODEL_CARD.md, DATA_CARD.md
└── requirements.txt, CITATION.cff
```

</details>

See also the [Model card](MODEL_CARD.md) and [Data card](DATA_CARD.md). Short versions are in the notebook's summary and on the [website](https://marzafiee.github.io/dumsor-from-space/), which also has a [plain-words walkthrough](https://marzafiee.github.io/dumsor-from-space/#plain).

## AI use

I used Notion AI as a tutor and pair programmer: to plan the structure, write and test helper code in `src/dumsor.py`, draft explanations, and build the website layout. I made the project decisions (question, hypotheses, clear-night rule, baseline, thresholds, split and models), ran every download and analysis myself, and checked every number against the notebook's own run.

## Acknowledgements and licences

- **Kwabena Bamfo**, for guidance and feedback throughout the project.
- **NASA Black Marble** (VNP46A2, Collection 2): Román, M. O., et al. (2018), *Remote Sensing of Environment*, 210, 113–143. Accessed through Google Earth Engine (Gorelick et al., 2017).
- **NASA POWER:** *These data were obtained from the NASA Langley Research Center (LaRC) POWER Project funded through the NASA Earth Science/Applied Science Program.* Accessed with PyClimExtract (Otoo).
- **nLine GridWatch:** Accra public data, © nLine, licensed under CC BY-NC 4.0. It is used here for non-commercial research. Only aggregates (monthly means, correlations, hourly shares) are published on the website.
- Code and text © 2026 Eyra Inez Anne-Marie Agbenu. The data keep their original licences.

Full references are at the end of the notebook. To cite this work, see [CITATION.cff](CITATION.cff).

<div align="center">
<br>
<sub><a href="#dumsor-from-space">Back to top</a></sub>
</div>
