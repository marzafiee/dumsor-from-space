"""Write the website's data files (docs/data.js and docs/results.js).

Run it from anywhere:  python scripts/export_site.py
The notebook also runs it in its last section.

Inputs : data/processed/city_nights_features.csv, config/, reports/tables/*.csv
Outputs: docs/data.js    city info, night-by-night series, model scores, effects
         docs/results.js the result tables the site quotes (missing tables become null)

Privacy: only aggregated GridWatch results (monthly means, correlations, hourly
shares) are exported. Raw GridWatch files in data/raw/gridwatch are never read here.
"""
import json
import sys
from datetime import date
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from src import dumsor as d  # noqa: E402

TAB, DOCS = ROOT / "reports/tables", ROOT / "docs"


def table(name, records=True):
    """One saved result table as JSON-ready rows (NaN -> null), or None if it does not exist yet."""
    path = TAB / name
    if not path.exists():
        return None
    df = pd.read_csv(path)
    return json.loads(df.round(3).to_json(orient="records", force_ascii=False)) if records else df


def main():
    DOCS.mkdir(exist_ok=True)
    t = pd.read_csv(ROOT / "data/processed/city_nights_features.csv", parse_dates=["date"])
    cities = pd.read_csv(ROOT / "config/cities.csv")
    metrics = table("model_metrics.csv", records=False)
    effects = table("ols_effects.csv", records=False)
    ceff = table("city_effects.csv", records=False)
    if metrics is None or effects is None or ceff is None:
        raise FileNotFoundError("Run the notebook first: reports/tables needs model_metrics, ols_effects and city_effects.")
    effects = effects[["feature", "coef", "lo", "hi", "p", "group"]]   # same shape as before

    outline_file = ROOT / "config/ghana_outline.geojson"
    outline = json.loads(outline_file.read_text(encoding="utf-8")) if outline_file.exists() else None

    u = d.model_frame(t)
    meta = dict(
        title="Dumsor from Space",
        subtitle="Does heavy rain or heat stress dim Ghana's regional capitals at night?",
        sample=False,
        generated=date.today().isoformat(),
        period=f"{pd.Timestamp(d.START):%b %Y} to {pd.Timestamp(d.END):%b %Y}",
        train="Jul 2022 to Dec 2023", test="2024",
        cutoff=d.CUTOFF, baseline_nights=d.BASE_N,
        clear_nights=int(t["clear_night"].sum()), usable_nights=len(u),
        rows=len(t), cities=int(t["city"].nunique()),
        sources=["NASA Black Marble VNP46A2 (Collection 2) via Google Earth Engine",
                 "NASA POWER daily weather via PyClimExtract",
                 "nLine GridWatch (Accra validation, CC BY-NC 4.0)"],
    )
    data_path = d.export_app_data(t, cities, metrics, effects, ceff, outline=outline, meta=meta,
                                  path=str(DOCS / "data.js"))

    gw_check = table("gridwatch_check.csv")
    results = dict(
        # same keys and shapes as the first version of the site
        worst=table("worst_misses_2024.csv"),
        by_city=table("error_by_city_2024.csv"),
        fit_gap=table("fit_gap.csv"),
        gw_monthly=table("gridwatch_monthly.csv"),
        gw_check={r["measure"]: r["value"] for r in gw_check} if gw_check else None,
        rain_outage=table("rain_outage_accra.csv"),
        humidity=table("humidity_check.csv"),
        simple=table("simple_effects.csv"),
        robustness=table("robustness_cutoffs.csv"),
        # added with the single-notebook version
        verdict=table("verdict.csv"),
        event_study=table("event_study.csv"),
        bootstrap=table("bootstrap_mae.csv"),
        clusters=table("ols_clusters.csv"),
        robustness_main=table("robustness_main.csv"),
        rain_bins=table("rain_bins.csv"),
        heat_bins=table("heat_bins.csv"),
        clear_share=table("clear_share_after_rain.csv"),
        sanity=table("sanity_checks.csv"),
        zone_climatology=table("zone_climatology.csv"),
        residual_by_month=table("residual_by_month_2024.csv"),
        importance=table("rf_importance.csv"),
        thresholds=table("thresholds.csv"),
        linkage=table("linkage_audit.csv"),
        missing_dates=table("missing_dates.csv"),
        gw_spearman=table("gridwatch_spearman.csv"),
        outage_hours=table("outage_hours.csv"),
        outage_timing=table("outage_timing.csv"),
        district_check=table("district_check.csv"),
    )
    settings = table("model_settings.csv")
    results["settings"] = {r["setting"]: r["value"] for r in settings} if settings else None
    with open(DOCS / "results.js", "w", encoding="utf-8") as f:
        f.write("window.RESULTS = " + json.dumps(results, ensure_ascii=False) + ";\n")

    have = [k for k, v in results.items() if v]
    missing = [k for k, v in results.items() if not v]
    size = Path(data_path).stat().st_size / 1e6
    print(f"wrote docs/data.js ({size:.2f} MB) and docs/results.js ({len(have)} of {len(results)} result blocks)")
    if missing:
        print("not available yet (the site hides these sections):", ", ".join(missing))


if __name__ == "__main__":
    main()
