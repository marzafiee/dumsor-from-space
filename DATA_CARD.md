# Data card: Dumsor from Space city-night table

*Format after Gebru et al. (2021), "Datasheets for datasets".* Numbers are from the notebook's run on the cached data.

## Motivation
Built to test whether heavy rain and heat stress are followed by dimming in Ghana's 16 regional capitals, and whether that dimming tracks real outages (CS461 Data Science, Ashesi University, Fall 2026). Creator and maintainer: Eyra Inez Anne-Marie Agbenu.

## Composition
- **File:** `data/processed/city_nights_features.csv`, rebuilt by the notebook.
- **One row** = one regional capital on one night. 16 capitals × 881 nights = **14,096 rows**: 5,364 clear nights, 5,044 with an anomaly (a full 30-night baseline).
- **Period:** 1 July 2022 to 31 December 2024 (weather from 1 June 2022, so the look-back windows are full on the first night).
- **Main columns:** `city`, `date`, `ntl_ok_mean` (radiance, nW/cm²/sr), `ok_frac` (clear share of the circle), `clear_night`, `baseline`, `anomaly_pct`, `anomaly_clip`, `rain_sum_1d`, `rain_sum_3d`, `heavy_rain_1d`, `heavy_rain_3d`, `hi_max_1d`, `hi_max_3d`, `heat_stress_1d`, `heat_stress_3d`, `placebo_rain_next`, `split`.

## Sources and licences
| Source | What is used | Licence |
|---|---|---|
| NASA Black Marble VNP46A2, Collection 2, via Google Earth Engine (`NASA/VIIRS/002/VNP46A2`) | BRDF-corrected, moonlight-adjusted night-time radiance and its quality flags, *not* the gap-filled band | NASA open data, free with citation |
| NASA POWER, via PyClimExtract | Daily precipitation, 2 m temperature and relative humidity | Free with the POWER acknowledgement |
| nLine GridWatch (Accra) | Daily SAIDI by district, and optional outage events, for validation only. Not part of this table | CC BY-NC 4.0 |

## Collection
- **Night lights:** Earth Engine reductions over a 10 km circle around each capital's centre, keeping only land pixels with quality flag 0 that are clear. One CSV per month in `data/raw/ntl_gee/`.
- **Weather:** the POWER grid cell containing each city centre, cached as `data/raw/nasa_power/weather_city_days.csv`.
- **GridWatch:** dashboard downloads saved in `data/raw/gridwatch/`.

## Preprocessing
- A night is **clear** if at least 50% of the circle's land pixels are clear and good quality.
- **Baseline:** the median of the city's previous 30 clear nights (at least 20 needed), using only earlier nights.
- **Anomaly:** 100 × (tonight − baseline) / baseline, capped at ±100 for models only.
- **Heat index:** recomputed with the US National Weather Service method (Rothfusz, 1990, with the NWS adjustments), because the simple formula jumps about 4 °C at 26.7 °C.
- **Thresholds:** heavy rain = a city's top 10% of days (at least 1 mm); heat stress = its top 10% of heat-index days. Both from 2022 to 2023 only.
- **Timing:** the image dated D is taken at about 01:30 on day D, so all weather features end on day D−1.

## Missing data and quirks
- 34 calendar dates (6 runs, the longest 27 July to 10 August 2022) have no image for any city. They are logged, never filled.
- About 62% of city-nights are cloudy. They stay in the table, flagged, and are left out of the models. Rain brings cloud: only 13.6% of nights after heavy rain are clear, against 40.5% of other nights.
- NASA POWER reports 750.9 mm of rain in Damongo on 12 August 2022, almost certainly an artefact of the gridded product. It never reaches a model row because the nights after it were cloudy.
- The coastal circles have fewer land pixels because the sea is masked out.
- Linkage audit (in the notebook): matching city keys across all files, no duplicates, and no unresolved join nulls.

## Uses
- **Suitable:** studying associations between weather and measured night light; teaching time-aware validation and leakage control.
- **Not suitable:** measuring outages, ranking places or utilities, or any decision about a single town or night.

## Distribution and privacy
- The repository is private. The public website shows only aggregates (effects, model scores, monthly means, correlations, hourly shares).
- Raw GridWatch files are never copied to `docs/`. If the repository is ever made public, check the GridWatch licence terms and consider removing `data/raw/gridwatch/` first.

## Maintenance
Rebuild everything with Restart & Run All. Set the `REFRESH_*` switches in the setup cell to re-download a source.
