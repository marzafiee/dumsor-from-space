# Model card: Dumsor from Space night-light anomaly model

*Format after Mitchell et al. (2019), "Model cards for model reporting".* Numbers are from the notebook's run on the cached data; the notebook's summary section holds the authoritative version.

## Model details
- **Developer:** Eyra Inez Anne-Marie Agbenu, Ashesi University (CS461 Data Science, Fall 2026).
- **Model:** random forest regressor (scikit-learn), 300 trees, at least 30 nights per leaf, `random_state=42`, inside a pipeline with `StandardScaler` for numeric inputs and one-hot encoding for city. Fitted on training rows only.
- **Compared with:** a city × month baseline (no weather, no look-ahead), multiple linear regression and KNN (with *k* chosen by time-ordered cross-validation), each with and without weather inputs.
- **Inference model (separate):** OLS of the anomaly on heavy-rain and heat-stress flags with city and month fixed effects and cloud share, errors clustered by city, by night and both ways (statsmodels). This model answers "is there an effect, and how big?". The forest answers "does weather help predict a new year?".
- **Code:** `src/dumsor.py` and `notebooks/dumsor_from_space.ipynb`.

## Intended use
- **Primary use:** research and teaching. Does everyday weather leave a measurable mark on what a 1:30 AM night-light image sees in Ghana's regional capitals?
- **Primary users:** the course instructor, data science students and researchers.
- **Out of scope:** outage detection or monitoring; confirming or denying that a place had power; compensation, tariff or regulatory decisions; ranking towns, districts or utilities; sending repair crews; any decision about a single night or a single town.

## Inputs and output
- **Output:** `anomaly_clip`, tonight's clear-sky radiance as a % difference from the median of the same city's previous 30 clear nights, capped at ±100.
- **Inputs:** rain over the 1 and 3 days before the night, heavy-rain flags, maximum heat index and heat-stress flags over the same windows (all from day D−1 and earlier, never the same day), cloud share of the circle (`ok_frac`), season (`month_sin`, `month_cos`) and city.

## Training and evaluation data
- **Training:** 2,787 clear city-nights, July 2022 to December 2023, 16 capitals.
- **Evaluation:** 2,257 clear city-nights in 2024, never used for fitting, tuning or thresholds.
- **Split:** by time. Thresholds, scalers and *k* are fitted on the training years only.

## Metrics (2024 test year)
| Model | MAE, all 16 | MAE, bright 11 | R² |
|---|---|---|---|
| Baseline (city × month) | 25.32 | 21.58 | 0.03 |
| Random forest, no weather | 25.07 | | |
| **Random forest** | **24.64** | **20.86** | **0.08** |

MAE is in percentage points of the anomaly. The paired, week-block bootstrap of the MAE differences is in the notebook (section D2) and on the website.

## Quantitative analyses
- **By city:** MAE ranges from 17.3 (Sunyani) to 37.8 (Damongo). The forest beats the baseline in 13 of 16 cities.
- **By month:** the model expected brighter nights than it saw in May and June 2024 (mean residual −14.6 and −20.2) and dimmer nights than it saw in September (+15.4).
- **Inference results:** heavy rain the day before −15.9 points (95% CI −21.6 to −10.2); heat stress not distinguishable from zero.

## Known failure modes
- **Sudden bright nights in faint towns.** The worst miss: Damongo, 28 August 2024, predicted −14.8%, actual +98.2%. Seven of the ten worst misses sit at the +100 cap.
- **Faint capitals** (Goaso, Sefwi Wiawso, Damongo, Nalerigu, Dambai) at about 1 nW: errors roughly double, because noise is a large share of the signal.
- **It misses Accra's outages.** GridWatch outage hours did not show up as dimming at 01:30, including during the 2024 dumsor.

## Ethical considerations
- **Missed outages:** "no dimming" must not be read as "supply was fine".
- **False alarms and equity:** the smallest, poorest towns get the noisiest estimates. They are reported separately and never ranked.
- **Political misuse:** Min (2019) found supply improvements followed votes in Ghana, so this project publishes no rankings.
- **Privacy:** GridWatch sensors sit in homes and businesses. Only district-day aggregates are used and only aggregates are published.

## Caveats and recommendations
- One overpass at about 01:30; weather from a ~50 km daily grid; the 2024 test year includes a supply crisis that was absent from training.
- Use the effect estimates, not single-night predictions. Pair any use with ground truth (outage records or schedules) before acting.
