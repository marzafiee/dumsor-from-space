"""
Dumsor from Space: shared helper functions (version 2, 7 Dec 2026).

The main notebook (notebooks/dumsor_from_space.ipynb) imports everything from
here, so each rule (heat index, clear night, anomaly, weather features) is
written once and used the same way everywhere.

Project decisions (hub decisions log, 4 and 7 Dec 2026):
- Clear night: at least 50% of the city circle is clear and high quality.
- Dimming anomaly: % difference from the median of that city's previous
  30 clear nights (past only, so no peeking ahead).
- Weather looks back 1 and 3 days, always starting the day BEFORE the night.
- Heavy rain / heat stress: the top 10% days for that city, with the cut
  worked out on training years only (Jul 2022 to Dec 2023).
- Train: Jul 2022 to Dec 2023. Test: all of 2024.

Version 2 keeps every v1 rule identical (so the v1 results still hold) and adds:
cached downloads, a linkage audit, the event study, two-way clustered errors,
dose-response bins, a paired block bootstrap and the GridWatch helpers.
"""
import json
import os
from pathlib import Path

import numpy as np
import pandas as pd

# ---------------------------------------------------------------------------
# Settings. Change them here and every notebook follows.
# ---------------------------------------------------------------------------
TRAIN_END = pd.Timestamp("2023-12-31")   # last training night
CUTOFF = 0.5          # share of the circle that must be clear for a night to count
LAGS = (1, 3)         # look-back windows in days
PCT = 0.90            # "top 10%" threshold for heavy rain and heat stress
MIN_RAIN_MM = 1.0     # heavy rain must also be at least 1 mm (guards dry cities)
BASE_N = 30           # baseline = median of the previous 30 clear nights
BASE_MIN = 20         # need at least 20 past clear nights before trusting it
CLIP = (-100, 100)    # cap extreme anomalies (cloud edges, glitches) for models

START, END = "2022-07-01", "2024-12-31"   # nights studied
WEATHER_START = "2022-06-01"              # a month early, so look-back windows are full
EVENT_WINDOW = range(-2, 6)               # event study: 2 nights before to 5 after a heavy-rain day
OVERPASS_HOUR = 1.5                       # Suomi NPP passes at about 01:30 (Ghana is on GMT all year)
GEE_PROJECT = "logical-voyage-442622-t2"

# The five capitals at about 1 nW: so dim that noise can look like dimming.
DIM_TOWNS = ["Goaso", "Sefwi Wiawso", "Nalerigu", "Damongo", "Dambai"]

# Climate zones for the north-vs-coast sanity check.
ZONES = {
    "Coast": ["Accra", "Cape Coast", "Sekondi-Takoradi"],
    "Forest & middle belt": ["Kumasi", "Koforidua", "Ho", "Sunyani", "Techiman", "Goaso", "Sefwi Wiawso"],
    "North": ["Tamale", "Bolgatanga", "Wa", "Damongo", "Nalerigu", "Dambai"],
}
ZONE_OF = {c: z for z, cs in ZONES.items() for c in cs}

# Feature lists used by the models.
FLAG_FEATS = [f"heavy_rain_{n}d" for n in LAGS] + [f"heat_stress_{n}d" for n in LAGS]
CONT_FEATS = [f"rain_sum_{n}d" for n in LAGS] + [f"hi_max_{n}d" for n in LAGS]
WEATHER_FEATS = FLAG_FEATS + CONT_FEATS
CONTROL_FEATS = ["ok_frac", "month_sin", "month_cos"]   # cloud cover + season
TARGET = "anomaly_clip"


def es_name(tau):
    """Event-study column for 'tau nights after a heavy-rain day' (tau < 0 = before)."""
    return f"es_rain_{'m' if tau < 0 else 'p'}{abs(tau)}"


ES_FEATS = [es_name(k) for k in EVENT_WINDOW]


# ---------------------------------------------------------------------------
# Heat index
# ---------------------------------------------------------------------------
def heat_index_nws(t_c, rh):
    """US National Weather Service heat index, input and output in deg C.

    Uses the simple formula on mild days and the Rothfusz regression (with
    the NWS humidity corrections) on hot days. This avoids the fake 4 degree
    cliff at 26.7 C that the bare Rothfusz version creates.
    Source: wpc.ncep.noaa.gov/html/heatindex_equation.shtml
    """
    T = np.asarray(t_c, dtype=float) * 9 / 5 + 32          # C to F
    rh = np.asarray(rh, dtype=float)
    simple = 0.5 * (T + 61 + (T - 68) * 1.2 + rh * 0.094)
    full = (-42.379 + 2.04901523 * T + 10.14333127 * rh - 0.22475541 * T * rh
            - 6.83783e-3 * T**2 - 5.481717e-2 * rh**2 + 1.22874e-3 * T**2 * rh
            + 8.5282e-4 * T * rh**2 - 1.99e-6 * T**2 * rh**2)
    with np.errstate(invalid="ignore"):                     # sqrt warning is harmless
        dry = ((13 - rh) / 4) * np.sqrt((17 - np.abs(T - 95)) / 17)
    full = np.where((rh < 13) & (T >= 80) & (T <= 112), full - dry, full)
    full = np.where((rh > 85) & (T >= 80) & (T <= 87),
                    full + ((rh - 85) / 10) * ((87 - T) / 5), full)
    hi_f = np.where((simple + T) / 2 >= 80, full, simple)
    return (hi_f - 32) * 5 / 9                              # F back to C


# ---------------------------------------------------------------------------
# Loading
# ---------------------------------------------------------------------------
def read_ntl_months(folder, pattern="ntl_*.csv"):
    """Join the monthly Earth Engine files (one row per circle per night)."""
    files = sorted(Path(folder).glob(pattern))
    if not files:
        raise FileNotFoundError(f"no {pattern} files in {folder}. Run the download cell "
                                "with REFRESH_NTL = True, or copy the cached files there.")
    ntl = pd.concat((pd.read_csv(f) for f in files), ignore_index=True)
    ntl["date"] = pd.to_datetime(ntl["date"])
    return ntl


def load_weather(path):
    """Read the cached NASA POWER file and recompute the heat index (NWS version)."""
    w = pd.read_csv(path, parse_dates=["time"])
    w = w.rename(columns={"point_id": "city", "time": "date"})
    w = w[["city", "date", "tp_mm", "t2m_c", "rh"]].copy()
    w["hi_c"] = heat_index_nws(w["t2m_c"], w["rh"])        # always the NWS version
    return w


def load_raw(ntl_dir="../data/raw/ntl_gee",
             weather_path="../data/raw/nasa_power/weather_city_days.csv"):
    """Read the cached night lights and weather (same parsing as the v1 notebooks)."""
    return read_ntl_months(ntl_dir), load_weather(weather_path)


# ---------------------------------------------------------------------------
# Night lights: clear nights and the dimming anomaly
# ---------------------------------------------------------------------------
def night_table(ntl, cutoff=CUTOFF, base_n=BASE_N, base_min=BASE_MIN):
    """One row per city night, with the clear night flag and the anomaly."""
    t = ntl.sort_values(["city", "date"]).copy()

    # How much of the circle was clear and high quality tonight (0 to 1).
    land_px = t.groupby("city")["ntl_count"].transform("max")   # full land circle
    t["ok_frac"] = t["ntl_ok_count"] / land_px
    t["clear_night"] = (t["ok_frac"] >= cutoff) & t["ntl_ok_mean"].notna()

    # Baseline uses clear nights only, and only nights BEFORE tonight (shift 1).
    c = t[t["clear_night"]].copy()
    c["baseline"] = c.groupby("city")["ntl_ok_mean"].transform(
        lambda s: s.shift(1).rolling(base_n, min_periods=base_min).median())
    c["baseline"] = c["baseline"].where(c["baseline"] > 0.1)    # avoid dividing by ~0
    c["anomaly_pct"] = 100 * (c["ntl_ok_mean"] - c["baseline"]) / c["baseline"]
    c["anomaly_clip"] = c["anomaly_pct"].clip(*CLIP)

    return t.merge(c[["city", "date", "baseline", "anomaly_pct", "anomaly_clip"]],
                   on=["city", "date"], how="left")


# ---------------------------------------------------------------------------
# Weather features (past only)
# ---------------------------------------------------------------------------
def weather_features(w, lags=LAGS, pct=PCT, train_end=TRAIN_END):
    """Past weather for each night. Night D uses days D-1, D-2, ... only.

    Why: the satellite passes at about 1:30 am, so the image dated D is
    taken before most of day D's weather happens.
    """
    w = w.sort_values(["city", "date"]).copy()

    # Thresholds come from training years only, so the test year stays unseen.
    train = w[w["date"] <= train_end]
    rain_cut = train.groupby("city")["tp_mm"].quantile(pct).clip(lower=MIN_RAIN_MM)
    heat_cut = train.groupby("city")["hi_c"].quantile(pct)
    w["heavy_rain"] = (w["tp_mm"] >= w["city"].map(rain_cut)).astype(int)
    w["heat_stress"] = (w["hi_c"] >= w["city"].map(heat_cut)).astype(int)

    g = w.groupby("city")
    for n in lags:
        past = lambda s, how: getattr(s.shift(1).rolling(n), how)()   # start at D-1
        w[f"rain_sum_{n}d"] = g["tp_mm"].transform(lambda s: past(s, "sum"))
        w[f"hi_max_{n}d"] = g["hi_c"].transform(lambda s: past(s, "max"))
        w[f"heavy_rain_{n}d"] = g["heavy_rain"].transform(lambda s: past(s, "max"))
        w[f"heat_stress_{n}d"] = g["heat_stress"].transform(lambda s: past(s, "max"))

    # Placebo: heavy rain on the day AFTER the night. It cannot cause dimming,
    # so if it "matters" as much as real rain, something else is going on.
    w["placebo_rain_next"] = g["heavy_rain"].shift(-1)

    # Event-study columns, for the event study only (never model features).
    # es_rain_p1 = heavy rain on day D-1 (same as heavy_rain_1d), es_rain_m1 = day D+1.
    for tau in EVENT_WINDOW:
        w[es_name(tau)] = g["heavy_rain"].shift(tau)

    # Keep same-day values for charts only, renamed so they never sneak into models.
    w = w.rename(columns={"tp_mm": "rain_same_day_mm", "hi_c": "hi_same_day_c"})
    thresholds = pd.DataFrame({"heavy_rain_mm": rain_cut, "heat_stress_hi_c": heat_cut})
    return w.drop(columns=["t2m_c", "rh", "heavy_rain", "heat_stress"]), thresholds


# ---------------------------------------------------------------------------
# The full table
# ---------------------------------------------------------------------------
def build_table(ntl, w, cutoff=CUTOFF):
    """Join nights and weather, add season, split and city group columns."""
    nights = night_table(ntl, cutoff=cutoff)
    feats, thresholds = weather_features(w)
    t = nights.merge(feats, on=["city", "date"], how="left", validate="one_to_one")
    t["month"] = t["date"].dt.month
    t["month_sin"] = np.sin(2 * np.pi * t["month"] / 12)    # season as a circle,
    t["month_cos"] = np.cos(2 * np.pi * t["month"] / 12)    # so Dec sits next to Jan
    t["split"] = np.where(t["date"] <= TRAIN_END, "train", "test")
    t["bright"] = ~t["city"].isin(DIM_TOWNS)
    return t, thresholds


def model_frame(t):
    """Rows the models can use: clear nights with an anomaly and all features."""
    cols = [TARGET] + WEATHER_FEATS + CONTROL_FEATS
    return t[t["clear_night"]].dropna(subset=cols).copy()


# ---------------------------------------------------------------------------
# Simple, explainable effect: dimming after heavy rain vs other nights
# ---------------------------------------------------------------------------
def mean_diff_ci(df, flag, y=TARGET, n_boot=2000, seed=42):
    """Mean anomaly on flagged nights minus other nights, with a 95% bootstrap CI."""
    rng = np.random.default_rng(seed)
    a = df.loc[df[flag] == 1, y].to_numpy()
    b = df.loc[df[flag] == 0, y].to_numpy()
    if len(a) < 5 or len(b) < 5:
        return dict(diff=np.nan, lo=np.nan, hi=np.nan, n_flag=len(a), n_other=len(b))
    boots = [rng.choice(a, len(a)).mean() - rng.choice(b, len(b)).mean()
             for _ in range(n_boot)]
    return dict(diff=a.mean() - b.mean(), lo=np.percentile(boots, 2.5),
                hi=np.percentile(boots, 97.5), n_flag=len(a), n_other=len(b))


def city_effects(df, flag="heavy_rain_1d"):
    """mean_diff_ci for every city, as a table."""
    rows = [dict(city=c, **mean_diff_ci(g, flag)) for c, g in df.groupby("city")]
    return pd.DataFrame(rows).sort_values("diff")


# ---------------------------------------------------------------------------
# Regression with uncertainty (statsmodels)
# ---------------------------------------------------------------------------
def ols_effects(df, feats=FLAG_FEATS, cluster="city"):
    """OLS of the anomaly on weather flags, controlling for city, month and cloud.

    Standard errors are clustered by city (default), because nights in the same
    city are not independent. cluster="date" groups the 16 cities on the same
    night (one storm hits many cities), and cluster="twoway" does both.
    Returns coefficient, standard error, 95% CI and p-value per feature.
    """
    import statsmodels.formula.api as smf
    df = df.dropna(subset=[TARGET, "ok_frac", "city", "month", *feats])   # keeps clusters aligned with rows
    formula = f"{TARGET} ~ " + " + ".join(feats) + " + ok_frac + C(city) + C(month)"
    import warnings
    with warnings.catch_warnings():
        # Two-way clustered covariances can come out slightly negative for a few city or
        # month dummies, so statsmodels warns about a sqrt of a negative number. Those are
        # control terms whose errors are never reported; the weather features are checked below.
        warnings.filterwarnings("ignore", message="invalid value encountered in sqrt", category=RuntimeWarning)
        fit = smf.ols(formula, data=df).fit(cov_type="cluster",
                                            cov_kwds={"groups": cluster_groups(df, cluster)})
        ci = fit.conf_int()
    if fit.bse[feats].isna().any():
        warnings.warn(f"no valid standard error for {list(fit.bse[feats][fit.bse[feats].isna()].index)}")
    return pd.DataFrame({"feature": feats, "coef": fit.params[feats].values,
                         "se": fit.bse[feats].values,
                         "lo": ci.loc[feats, 0].values, "hi": ci.loc[feats, 1].values,
                         "p": fit.pvalues[feats].values, "n": int(fit.nobs), "cluster": cluster})


def cluster_groups(df, how="city"):
    """Cluster ids for statsmodels: one column (city or date) or two (two-way)."""
    city = df["city"].astype("category").cat.codes.to_numpy(dtype="int64")
    date = pd.factorize(df["date"])[0].astype("int64")
    if how == "city":
        return city
    if how == "date":
        return date
    if how == "twoway":
        return np.column_stack([city, date])
    raise ValueError("cluster must be 'city', 'date' or 'twoway'")


# ---------------------------------------------------------------------------
# Files, downloads and caches
# ---------------------------------------------------------------------------
def check_files(manifest):
    """Check every input exists. manifest: list of (label, path, required)."""
    rows = []
    for label, path, required in manifest:
        p = Path(path)
        files = sorted(p.glob("*.csv")) if p.is_dir() else ([p] if p.exists() else [])
        size = sum(f.stat().st_size for f in files)
        rows.append(dict(input=label, path=str(path), files=len(files),
                         size_mb=round(size / 1e6, 2), required=required, found=bool(files)))
    out = pd.DataFrame(rows)
    missing = out[out["required"] & ~out["found"]]
    if len(missing):
        raise FileNotFoundError("missing required inputs: " + ", ".join(missing["path"]))
    return out


def gee_nights(points, name_col, radius_m, start, end, out_dir, project=GEE_PROJECT,
               prefix="ntl", scale=500):
    """Download nightly Black Marble statistics for circles around points (Earth Engine).

    One CSV per month in out_dir; months already on disk are skipped, so a
    crash can be resumed. Rules (same as the v1 notebook 01):
    land pixels only (QF_Cloud_Mask bits 1-3 != 3), confident clear
    (bits 6-7 == 0) and Mandatory_Quality_Flag == 0 for the 'ok' statistics.
    """
    import ee                                              # only needed for a refresh
    try:
        ee.Initialize(project=project)
    except Exception:
        ee.Authenticate()
        ee.Initialize(project=project)

    keep = [c for c in points.columns if c not in ("lat", "lon")]
    py = lambda v: v.item() if hasattr(v, "item") else v   # numpy -> plain Python for ee
    fc = ee.FeatureCollection([
        ee.Feature(ee.Geometry.Point([float(r["lon"]), float(r["lat"])]).buffer(radius_m),
                   {c: py(r[c]) for c in keep})
        for _, r in points.iterrows()])
    col = ee.ImageCollection("NASA/VIIRS/002/VNP46A2")
    reducer = ee.Reducer.mean().combine(ee.Reducer.count(), sharedInputs=True)

    def per_night(img):
        cloud = img.select("QF_Cloud_Mask")
        land = cloud.rightShift(1).bitwiseAnd(7).neq(3)     # bits 1 to 3: 3 = sea, drop it
        clear = cloud.rightShift(6).bitwiseAnd(3).eq(0)     # bits 6 to 7: 0 = confident clear
        good = img.select("Mandatory_Quality_Flag").eq(0)   # Collection 2: only 0 is high quality
        ntl = img.select("DNB_BRDF_Corrected_NTL")
        stack = (ntl.rename("ntl")
                 .addBands(ntl.updateMask(clear.And(good)).rename("ntl_ok"))
                 .updateMask(land))
        date = img.date().format("YYYY-MM-dd")
        stats = stack.reduceRegions(collection=fc, reducer=reducer, scale=scale)
        return stats.map(lambda f: f.setGeometry(None).set("date", date))

    os.makedirs(out_dir, exist_ok=True)
    for m in pd.date_range(start, end, freq="MS"):
        out = Path(out_dir) / f"{prefix}_{m:%Y-%m}.csv"
        if out.exists():
            continue                                       # already done, skip
        nxt = m + pd.offsets.MonthBegin(1)
        nights = col.filterDate(m.strftime("%Y-%m-%d"), nxt.strftime("%Y-%m-%d"))
        feats = nights.map(per_night).flatten().getInfo()["features"]
        pd.DataFrame([f["properties"] for f in feats]).to_csv(out, index=False)
        print(f"{m:%Y-%m}: {len(feats)} rows")


def fetch_power(cities, path, start=WEATHER_START, end=END, refresh=False):
    """NASA POWER daily weather via PyClimExtract, cached to one CSV.

    Downloads only when refresh=True or the cache is missing. The cache is the
    PyClimExtract output exactly as returned (the raw response).
    """
    path = Path(path)
    if path.exists() and not refresh:
        print("using cached weather:", f"{path.parent.name}/{path.name}")   # short path, no user folder
        return path
    from pyclimextract.sources import extract_power        # only needed for a refresh
    windows = pd.DataFrame({"point_id": cities["city"], "lat": cities["lat"], "lon": cities["lon"],
                            "start_date": pd.Timestamp(start), "end_date": pd.Timestamp(end)})
    weather = extract_power(windows)
    path.parent.mkdir(parents=True, exist_ok=True)
    weather.to_csv(path, index=False)
    print("downloaded", weather.shape, "->", path)
    return path


def heat_index_basic(t_c, rh):
    """The 'basic' heat index some packages use: Rothfusz above 80 F, else air temperature.

    Kept only to show the bug: it jumps by about 4 C at 26.7 C (80 F).
    """
    T = np.asarray(t_c, dtype=float) * 9 / 5 + 32
    rh = np.asarray(rh, dtype=float)
    full = (-42.379 + 2.04901523 * T + 10.14333127 * rh - 0.22475541 * T * rh
            - 6.83783e-3 * T**2 - 5.481717e-2 * rh**2 + 1.22874e-3 * T**2 * rh
            + 8.5282e-4 * T * rh**2 - 1.99e-6 * T**2 * rh**2)
    return (np.where(T >= 80, full, T) - 32) * 5 / 9


# ---------------------------------------------------------------------------
# Linkage audit
# ---------------------------------------------------------------------------
def missing_date_runs(dates, start=START, end=END):
    """Runs of calendar dates with no satellite image at all."""
    have = set(pd.to_datetime(pd.Series(dates)).dt.normalize())
    miss = [x for x in pd.date_range(start, end) if x not in have]
    if not miss:
        return pd.DataFrame(columns=["first", "last", "days"])
    s = pd.Series(miss)
    run = (s.diff() != pd.Timedelta(days=1)).cumsum()
    return (s.groupby(run).agg(first="min", last="max", days="size")
             .reset_index(drop=True))


def linkage_audit(ntl, w, cities, start=START, end=END):
    """One table of join checks between the config, night lights and weather."""
    cfg, n_c, w_c = set(cities["city"]), set(ntl["city"]), set(w["city"])
    bad_names = sorted((cfg ^ n_c) | (cfg ^ w_c))
    dup_n = int(ntl.duplicated(["city", "date"]).sum())
    dup_w = int(w.duplicated(["city", "date"]).sum())
    per_city = ntl.groupby("city")["date"].nunique()
    runs = missing_date_runs(ntl["date"], start, end)
    joined = ntl[["city", "date"]].merge(w[["city", "date"]], how="left", indicator=True)
    no_weather = int((joined["_merge"] == "left_only").sum())
    w_na = int(w[["tp_mm", "t2m_c", "rh"]].isna().sum().sum())
    lead = (pd.Timestamp(start) - w["date"].min()).days
    rows = [
        ("cities in config / night lights / weather", f"{len(cfg)} / {len(n_c)} / {len(w_c)}",
         len(cfg) == len(n_c) == len(w_c)),
        ("city names that do not match across files", ", ".join(bad_names) or "none", not bad_names),
        ("duplicate city-night rows (night lights, weather)", f"{dup_n}, {dup_w}", dup_n == dup_w == 0),
        ("nights per city (min to max)", f"{per_city.min()} to {per_city.max()}",
         per_city.min() == per_city.max()),
        ("calendar dates with no image for any city",
         f"{int(runs['days'].sum())} in {len(runs)} runs", None),
        ("night-light rows with no weather row", no_weather, no_weather == 0),
        ("weather days before the first night (look-back warm-up)", lead, lead >= max(LAGS)),
        ("missing weather values (rain, temperature, humidity)", w_na, w_na == 0),
    ]
    out = pd.DataFrame(rows, columns=["check", "result", "pass"])
    out["pass"] = out["pass"].map({True: "yes", False: "NO", None: "info"})
    return out


def haversine_km(lat1, lon1, lat2, lon2):
    """Great-circle distance in km."""
    lat1, lon1, lat2, lon2 = map(np.radians, (lat1, lon1, lat2, lon2))
    a = np.sin((lat2 - lat1) / 2) ** 2 + np.cos(lat1) * np.cos(lat2) * np.sin((lon2 - lon1) / 2) ** 2
    return 6371.0 * 2 * np.arcsin(np.sqrt(a))


# ---------------------------------------------------------------------------
# Rigour pack: event study, dose-response, paired bootstrap, rank correlation
# ---------------------------------------------------------------------------
def event_study(df, clusters=("city", "date", "twoway")):
    """Anomaly vs heavy rain 2 nights before to 5 nights after, in one regression.

    Same controls as ols_effects (ok_frac, city, month). Leads (tau < 0) are
    placebos: rain that has not happened yet cannot dim tonight.
    """
    e = df.dropna(subset=ES_FEATS + [TARGET, "ok_frac"]).copy()
    out = []
    for how in clusters:
        r = ols_effects(e, ES_FEATS, cluster=how)
        r["tau"] = list(EVENT_WINDOW)
        out.append(r)
    out = pd.concat(out, ignore_index=True)
    out["rain_day"] = out["tau"].map(lambda k: "D" if k == 0 else f"D{-k:+d}")
    out["n_events"] = out["feature"].map(e[ES_FEATS].sum()).astype(int)
    return out


def bin_effects(df, col, edges, labels, y=TARGET, n_boot=2000, seed=42):
    """Mean anomaly in each bin of col minus the first (reference) bin, 95% bootstrap CI."""
    b = pd.cut(df[col], edges, labels=labels, right=False)
    ref = df.loc[b == labels[0], y].to_numpy()
    rng = np.random.default_rng(seed)
    rows = []
    for lab in labels:
        a = df.loc[b == lab, y].to_numpy()
        row = dict(bin=lab, n=len(a), mean=a.mean() if len(a) else np.nan)
        if lab == labels[0] or len(a) < 5:
            row.update(diff=0.0 if lab == labels[0] else np.nan, lo=np.nan, hi=np.nan)
        else:
            boots = [rng.choice(a, len(a)).mean() - rng.choice(ref, len(ref)).mean()
                     for _ in range(n_boot)]
            row.update(diff=a.mean() - ref.mean(), lo=np.percentile(boots, 2.5),
                       hi=np.percentile(boots, 97.5))
        rows.append(row)
    return pd.DataFrame(rows)


def paired_bootstrap_mae(y, pred_a, pred_b, blocks, n_boot=2000, seed=42):
    """MAE(a) - MAE(b) on the same nights, resampling whole blocks (e.g. ISO weeks).

    Negative = model a is better. Blocks keep nights that share weather
    (all 16 cities in one week) together, so the interval is not too narrow.
    """
    y, pa, pb = (np.asarray(v, dtype=float) for v in (y, pred_a, pred_b))
    gap = np.abs(y - pa) - np.abs(y - pb)
    s = pd.DataFrame({"gap": gap, "block": np.asarray(blocks)}).groupby("block")["gap"].agg(["sum", "count"])
    rng = np.random.default_rng(seed)
    idx = rng.integers(0, len(s), size=(n_boot, len(s)))
    boot = s["sum"].to_numpy()[idx].sum(axis=1) / s["count"].to_numpy()[idx].sum(axis=1)
    return dict(diff=gap.mean(), lo=np.percentile(boot, 2.5), hi=np.percentile(boot, 97.5),
                share_a_better=(boot < 0).mean(), nights=len(gap), blocks=len(s))


def spearman(a, b):
    """Spearman = Pearson correlation of the ranks (robust to a few huge outage days)."""
    return pd.Series(a).rank().corr(pd.Series(b).rank())


def spearman_ci(a, b, n_boot=2000, seed=42):
    """Spearman correlation with a 95% bootstrap interval (resampling pairs)."""
    a, b = np.asarray(a, dtype=float), np.asarray(b, dtype=float)
    ok = ~(np.isnan(a) | np.isnan(b))
    a, b = a[ok], b[ok]
    rng = np.random.default_rng(seed)
    boots = []
    for _ in range(n_boot):
        i = rng.integers(0, len(a), len(a))
        boots.append(spearman(a[i], b[i]))
    return dict(rho=spearman(a, b), lo=np.nanpercentile(boots, 2.5),
                hi=np.nanpercentile(boots, 97.5), n=len(a))


# ---------------------------------------------------------------------------
# GridWatch (nLine) helpers
# ---------------------------------------------------------------------------
def norm_name(s):
    """'Korle-Bu' and 'korle bu' -> 'korlebu', so district names match across files."""
    return "".join(ch for ch in str(s).lower() if ch.isalnum())


def to_time(s):
    """Epoch numbers (s, ms or us, guessed from size) or text -> naive GMT timestamps."""
    if pd.api.types.is_numeric_dtype(s):
        v = pd.to_numeric(s, errors="coerce").astype(float)
        med = v.abs().median()
        unit = "us" if med > 1e14 else "ms" if med > 1e11 else "s"
        return pd.to_datetime(v, unit=unit)
    t = pd.to_datetime(s, errors="coerce", utc=True)       # Ghana is GMT, no daylight saving
    return t.dt.tz_convert(None)


def load_gridwatch_daily(path, start=START, end=END):
    """GridWatch daily SAIDI per district: date, district, saidi (hours per customer)."""
    gw = pd.read_csv(path)
    cols = {c.lower(): c for c in gw.columns}
    tcol = next(cols[k] for k in ("time", "date", "day", "timestamp") if k in cols)
    vcol = next(c for c in gw.columns if "saidi" in c.lower())
    dcol = cols.get("district")
    out = pd.DataFrame({"date": to_time(gw[tcol]).dt.normalize(),
                        "district": gw[dcol] if dcol else "all",
                        "saidi": pd.to_numeric(gw[vcol], errors="coerce")})
    return out[(out["date"] >= start) & (out["date"] <= end)].reset_index(drop=True)


def gridwatch_city_daily(gwd, districts=None):
    """One row per day: mean SAIDI across the districts that reported, and how many."""
    g = gwd if districts is None else gwd[gwd["district"].map(norm_name).isin(
        {norm_name(x) for x in districts})]
    return (g.groupby("date").agg(saidi=("saidi", "mean"), n_districts=("district", "nunique"))
             .reset_index())


_START_KEYS = ("start_time", "starttime", "start", "begin", "outage_time", "time", "date")
_END_KEYS = ("end_time", "endtime", "restor", "end", "stop", "finish")
_DUR_KEYS = ("duration", "length", "minutes", "mins", "hours", "secs", "seconds")
_DIST_KEYS = ("district", "region", "area", "zone", "neighbourhood", "neighborhood",
              "location", "site", "feeder")


def _find_col(columns, keys, avoid=()):
    low = {c: c.lower().strip().replace(" ", "_") for c in columns}
    for k in keys:
        for c, l in low.items():
            if k in l and not any(a in l for a in avoid):
                return c
    return None


def guess_outage_columns(columns):
    """Best guess at which columns hold start, end, duration and district."""
    return dict(start=_find_col(columns, _START_KEYS, avoid=("end", "restor", "stop")),
                end=_find_col(columns, _END_KEYS, avoid=("start", "begin", "pending")),
                duration=_find_col(columns, _DUR_KEYS),
                district=_find_col(columns, _DIST_KEYS))


def load_gridwatch_outages(path, columns=None, duration_unit=None, max_hours=72):
    """GridWatch outage events -> start, end, hours, district (GMT = Ghana time).

    The download's column names are not documented, so they are guessed
    (override with columns=dict(start=..., end=..., duration=..., district=...)).
    Durations without a unit in the name are read as minutes if the median is
    under 1,000, else seconds (override with duration_unit).
    """
    raw = pd.read_csv(path)
    cols = guess_outage_columns(raw.columns)
    cols.update({k: v for k, v in (columns or {}).items() if v})
    if cols["start"] is None:
        raise ValueError(f"no start-time column found in {list(raw.columns)}")
    out = pd.DataFrame({"start": to_time(raw[cols["start"]])})
    year = out["start"].dt.year.median()
    if not 2010 <= year <= 2035:                 # e.g. epoch numbers read with the wrong unit
        raise ValueError(f"start times in {cols['start']!r} parse to about {year:.0f}; "
                         "pass columns=... or convert the times before loading")
    if cols["end"] is not None:
        out["end"] = to_time(raw[cols["end"]])
    elif cols["duration"] is not None:
        dur = pd.to_numeric(raw[cols["duration"]], errors="coerce")
        name = cols["duration"].lower()
        unit = duration_unit or ("h" if ("hour" in name or "hrs" in name) else
                                 "ms" if name.endswith("_ms") else
                                 "s" if "sec" in name else
                                 "min" if "min" in name else
                                 "min" if dur.median() < 1000 else "s")
        out["end"] = out["start"] + pd.to_timedelta(dur, unit=unit)
        cols["duration_unit"] = unit
    else:
        raise ValueError("need an end-time or a duration column")
    out["district"] = raw[cols["district"]].astype(str) if cols["district"] else "all"
    out["hours"] = (out["end"] - out["start"]) / pd.Timedelta(hours=1)
    n0 = len(out)
    out = out[out["start"].notna() & out["end"].notna() & (out["hours"] > 0)
              & (out["hours"] <= max_hours)].reset_index(drop=True)
    out.attrs.update(columns=cols, dropped=n0 - len(out), raw_rows=n0)
    return out


def outage_activity(out, start=None, end=None):
    """Outages in progress at every minute (difference-array trick: +1 at start, -1 at end)."""
    t0 = (pd.Timestamp(start) if start else out["start"].min()).floor("D")
    t1 = (pd.Timestamp(end) if end else out["end"].max()).ceil("D")
    n = int((t1 - t0) / pd.Timedelta(minutes=1))
    s = ((out["start"] - t0) / pd.Timedelta(minutes=1)).round().clip(0, n).astype(int).to_numpy()
    e = ((out["end"] - t0) / pd.Timedelta(minutes=1)).round().clip(0, n).astype(int).to_numpy()
    diff = np.zeros(n + 1)
    np.add.at(diff, s, 1)
    np.add.at(diff, e, -1)
    return pd.Series(np.cumsum(diff)[:-1], index=pd.date_range(t0, periods=n, freq="min"))


def next_overpass(ts, hour=OVERPASS_HOUR):
    """The first satellite overpass (about 01:30) at or after each timestamp."""
    ts = pd.Series(ts)
    first = ts.dt.normalize() + pd.Timedelta(hours=hour)
    return first.where(first >= ts, first + pd.Timedelta(days=1))


def flyover_share(out, hour=OVERPASS_HOUR):
    """Share of outages still in progress at the next overpass (the only ones a 01:30 image can see)."""
    if len(out) == 0:
        return np.nan
    return float((next_overpass(out["start"], hour).to_numpy() <= out["end"].to_numpy()).mean())


# ---------------------------------------------------------------------------
# Saving
# ---------------------------------------------------------------------------
def wrap_titles(fig, char_em=0.6):
    """Wrap axis titles that are wider than their axis (takeaway titles can be long).

    Titles can sit on the left, centre or right (this project puts them on the left),
    so all three slots are checked.
    """
    import textwrap
    for ax in fig.axes:
        width_pt = ax.get_position().width * fig.get_figwidth() * 72
        for loc in ("left", "center", "right"):
            title = ax.get_title(loc=loc)
            if not title or "\n" in title:
                continue
            # the text object behind each slot (keeps any custom font size or colour)
            artist = getattr(ax, {"left": "_left_title", "center": "title",
                                  "right": "_right_title"}[loc], ax.title)
            max_chars = max(24, int(width_pt / (artist.get_fontsize() * char_em)))
            if len(title) > max_chars:
                artist.set_text(textwrap.fill(title, max_chars))


def savefig(fig, path, dpi=150):
    """Save a figure and return the path.

    Folders are created as needed, long titles are wrapped, and the panels are
    re-spaced so titles and tick labels never run into the next panel.
    """
    import warnings
    from matplotlib.layout_engine import ConstrainedLayoutEngine
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    wrap_titles(fig)
    if not isinstance(fig.get_layout_engine(), ConstrainedLayoutEngine):
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")   # tight_layout warns about odd axes and skips them
            fig.tight_layout()
    fig.savefig(path, dpi=dpi, bbox_inches="tight")
    return path


# ---------------------------------------------------------------------------
# Export for the web dashboard
# ---------------------------------------------------------------------------
def _clean(x, nd=2):
    """Round numbers and turn NaN into None so the JSON is valid."""
    if x is None or (isinstance(x, float) and np.isnan(x)):
        return None
    if isinstance(x, (np.floating, float)):
        return None if np.isnan(x) else round(float(x), nd)
    if isinstance(x, (np.integer,)):
        return int(x)
    return x


def export_app_data(t, cities, metrics, effects, ceff, outline=None, meta=None,
                    path="../docs/data.js", extra=None):
    """Write everything the dashboard needs into one small JavaScript file.

    A .js file (not .json) means index.html works by double clicking it,
    with no web server needed.
    """
    med = t[t["clear_night"]].groupby("city")["ntl_ok_mean"].median()
    nclear = t[t["clear_night"]].groupby("city").size()
    ce = ceff.set_index("city")
    city_rows = []
    for c in cities.itertuples():
        e = ce.loc[c.city] if c.city in ce.index else {}
        city_rows.append(dict(city=c.city, region=c.region, lat=c.lat, lon=c.lon,
                              median_ntl=_clean(med.get(c.city)), clear_nights=int(nclear.get(c.city, 0)),
                              dim_town=c.city in DIM_TOWNS,
                              effect=_clean(e.get("diff")), lo=_clean(e.get("lo")), hi=_clean(e.get("hi")),
                              n_flag=_clean(e.get("n_flag"))))
    series = {}
    for c, g in t.sort_values("date").groupby("city"):
        clear = g["clear_night"]
        series[c] = dict(
            date=g["date"].dt.strftime("%Y-%m-%d").tolist(),
            ntl=[_clean(v) if k else None for v, k in zip(g["ntl_ok_mean"], clear)],
            base=[_clean(v) for v in g["baseline"]],
            anom=[_clean(v, 1) for v in g["anomaly_pct"]],
            rain=[_clean(v, 1) for v in g["rain_sum_1d"]],
            hi=[_clean(v, 1) for v in g["hi_max_1d"]],
            heavy=[_clean(v) for v in g["heavy_rain_1d"]],
        )
    payload = dict(meta=meta or {}, outline=outline, cities=city_rows, series=series,
                   metrics=[{k: _clean(v) for k, v in r.items()} for r in metrics.to_dict("records")],
                   effects=[{k: _clean(v, 3) for k, v in r.items()} for r in effects.to_dict("records")])
    payload.update(extra or {})          # e.g. the GridWatch join for chapter V
    with open(path, "w", encoding="utf-8") as f:
        f.write("window.DUMSOR = " + json.dumps(payload, separators=(",", ":")) + ";\n")
    return path
