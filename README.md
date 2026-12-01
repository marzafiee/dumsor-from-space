# Ghana Night Grid

**CS461 Data Science, Fall 2026, Assignment 1: Climate Modelling**
Author: Inez Anne-Marie · Due: Friday 4 December 2026, 23:59 (Africa/Accra)

Do heavy-rain and heat-stress days dim Ghana's regional capitals on the next clear nights,
beyond what each city's own seasonal pattern predicts?

This project links NASA POWER daily weather (via PyClimExtract) to NASA Black Marble
night-time lights for Ghana's 16 regional capitals (mid-2018 to 2024), and checks the
night-lights signal against ground-truth outage sensors in Accra (nLine GridWatch).

## Data sources

| Source | Role | Access |
|---|---|---|
| NASA POWER via PyClimExtract | Weather features (rain, temperature, humidity, heat index) | No account |
| NASA Black Marble VNP46A2 (S-NPP) | Outcome: nightly radiance | NASA Earthdata token (BlackMarblePy) |
| NASA Black Marble VJ146A2 (NOAA-20) | Extra clear nights (optional) | Manual download from LAADS DAAC |
| NASA FIRMS | Fire mask for northern capitals | Earthdata login / MAP_KEY |
| CHIRPS via PyClimExtract | Rainfall cross-check | No account |
| nLine GridWatch (Accra) | Validation: real outages | API key via request form |
| Ghana Healthsites (HDX, OpenStreetMap) | Health facilities at risk | Open download |
| Ghana 2021 Census / WorldPop | People affected | Open download |

Cite each source as requested on its own page. Check GridWatch sharing terms before
bundling or publishing any GridWatch data.

## Repository structure

```
ghana-night-grid/
├── README.md
├── requirements.txt          # top-level dependencies
├── requirements-lock.txt     # exact versions (create with pip freeze once everything works)
├── .env.example              # copy to .env and add tokens (never commit .env)
├── config/
│   └── cities.csv            # 16 regional capitals: coordinates and utility
├── data/
│   ├── raw/                  # untouched downloads, never edited in place
│   ├── interim/              # per-city nightly extracts, cleaned weather
│   └── processed/            # analysis-ready city-night table
├── notebooks/
│   ├── 00_smoke_tests.ipynb  # scratch space for first tests
│   └── night_grid_analysis.ipynb   # the submission notebook
├── src/nightgrid/            # reusable functions imported by the notebook
├── scripts/                  # reproducible download scripts for large files
├── reports/
│   ├── figures/
│   ├── model_card.md
│   └── video_outline.md
└── tests/
```

## Setup

### 1. Environment

Windows (PowerShell):

```powershell
py -3.11 -m venv .venv
.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

macOS / Linux:

```bash
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

If geopandas or rasterio fail to install, use conda-forge instead:
`conda create -n nightgrid -c conda-forge python=3.11 geopandas rasterio rasterstats`

### 2. PyClimExtract (course tool, installed from GitHub)

Clone it next to this repo, not inside it:

```bash
cd ..
git clone https://github.com/Joseph1Otoo/PyClimExtract.git
cd PyClimExtract
pip install -e ".[download,dev]"
git rev-parse HEAD        # record this commit hash below
cd ../ghana-night-grid
```

PyClimExtract commit used: `PASTE_HASH_HERE`

### 3. Secrets

```bash
cp .env.example .env      # Windows: copy .env.example .env
```

Then add your NASA Earthdata token, FIRMS MAP_KEY and GridWatch API key to `.env`.

### 4. Lock versions

Once everything runs:

```bash
pip freeze > requirements-lock.txt
```

## How to run

1. Run the download scripts in `scripts/` (or use the cached files in `data/`).
2. Open `notebooks/night_grid_analysis.ipynb`.
3. Restart the kernel and Run All. The notebook reads cached data and does not need the APIs.

## Rules this project never breaks

- Weather windows end the day **before** each night.
- Baselines, thresholds, z-scores and scalers are fit on training years only.
- Nothing is tuned on the 2023 to 2024 test years.
- Black Marble `variable` is always set explicitly.
- Missing values stay NaN, never 0.
- Raw files are never edited in place.

## Submission bundle

- `notebooks/night_grid_analysis.ipynb`, saved with outputs after a clean Restart & Run All
- Raw external data in `data/raw/`, or a script in `scripts/` for anything too large to bundle (such as Black Marble tiles)
- Cached NASA POWER weather as CSV in `data/raw/power/`
- `src/` if the notebook imports from it (then submit the whole repo as one zip so the imports work)
- `README.md` and `requirements-lock.txt`
- Video link: Google Drive, Anyone with the link: Viewer, tested in incognito

## AI use

The notebook opens with a short note on how AI tools were used, as the brief requires.

## Acknowledgements

PyClimExtract was developed by Dr. Joseph Otoo (Ashesi University). Night-time lights:
NASA Black Marble. Weather: NASA POWER. Fires: NASA FIRMS. Outage data: nLine GridWatch.
