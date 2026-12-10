
import csv
import json
from pathlib import Path

from flask import Flask, jsonify, render_template, send_file, send_from_directory


# =========================================================
# Project paths
# =========================================================

ROOT = Path(__file__).resolve().parents[1]

DATA_DIR = ROOT / "outputs" / "pklot_analytics"

LAYOUT_PATH = (
    ROOT
    / "configs"
    / "pklot_PUCPR_2012-10-29_slots.json"
)

BACKGROUND_PATH = (
    ROOT
    / "data"
    / "interim"
    / "pucpr"
    / "parking_scene.jpg"
)

VIDEO_DIR = ROOT / "outputs" / "videos"
VIDEO_PATH = VIDEO_DIR / "parking_occupancy_h264.mp4"

app = Flask(__name__)


# =========================================================
# Data loading functions
# =========================================================

def load_json(path):
    if not path.exists():
        raise FileNotFoundError(f"JSON file not found: {path}")

    with path.open("r", encoding="utf-8") as file:
        return json.load(file)


def load_csv(filename):
    path = DATA_DIR / filename

    if not path.exists():
        raise FileNotFoundError(f"CSV file not found: {path}")

    with path.open("r", encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file))


# =========================================================
# Build dwell-time data
# =========================================================

def build_dwell_data():
    rows = load_csv("pklot_slots.csv")

    dwell = {}

    for row in rows:
        spot_id = str(int(row["SpotID"]))

        occupied_hours = float(row["OccupiedHours"] or 0)

        completed_events = int(row["CompletedEvents"] or 0)
        open_events = int(row["OpenEvents"] or 0)

        dwell[spot_id] = {
            "occupied_minutes": round(
                occupied_hours * 60, 2
            ),
            "occupied_seconds": round(
                occupied_hours * 3600, 2
            ),
            "episode_count": (
                completed_events + open_events
            ),
            "average_episode_minutes": (
                float(row["MeanObservedMinutes"])
                if row["MeanObservedMinutes"]
                else 0
            ),
            "max_episode_minutes": (
                float(row["MaxObservedMinutes"])
                if row["MaxObservedMinutes"]
                else 0
            ),
            "occupancy_rate": float(
                row["OccupancyRate"] or 0
            ),
        }

    return dwell


# =========================================================
# Build hourly occupancy data
# =========================================================

def build_hourly_data():
    rows = load_csv("pklot_hourly.csv")

    hourly = {}

    for row in rows:
        hour = row["Hour"]

        occupancy_rate = float(
            row["OccupancyRate"] or 0
        )

        occupied_slot_hours = float(
            row["OccupiedSlotHours"] or 0
        )

        observed_slot_hours = float(
            row["ObservedSlotHours"] or 0
        )

        average_occupied_slots = (
            occupied_slot_hours / observed_slot_hours
            if observed_slot_hours > 0
            else 0
        )

        hourly[hour] = {
            "average_occupancy_rate": occupancy_rate,
            "average_occupancy_percent": round(
                occupancy_rate * 100, 2
            ),
            "average_occupied_slots": round(
                average_occupied_slots, 2
            ),
            "sample_count": observed_slot_hours,
            "occupied_slot_hours": occupied_slot_hours,
            "observed_slot_hours": observed_slot_hours,
        }

    return hourly


# =========================================================
# Build summary data
# =========================================================

def build_summary(hourly):
    summary = load_json(
        DATA_DIR / "pklot_summary.json"
    )

    # Compatibility with the existing dashboard JavaScript
    summary["total_frames"] = summary.get(
        "total_observations", 0
    )

    if hourly:
        peak_hour = max(
            hourly,
            key=lambda key: hourly[key][
                "average_occupancy_rate"
            ]
        )

        summary["peak_hour"] = peak_hour

        summary["peak_occupancy_percent"] = (
            hourly[peak_hour][
                "average_occupancy_percent"
            ]
        )

        total_observed_hours = sum(
            item["observed_slot_hours"]
            for item in hourly.values()
        )

        if total_observed_hours > 0:
            weighted_average = sum(
                item["average_occupancy_percent"]
                * item["observed_slot_hours"]
                for item in hourly.values()
            ) / total_observed_hours

            summary["average_occupancy_percent"] = round(
                weighted_average, 2
            )

    return summary


# =========================================================
# Main dashboard
# =========================================================

@app.route("/")
def index():
    return render_template("index.html")


# =========================================================
# Analytics API
# =========================================================

@app.route("/api/analytics")
def analytics():
    try:
        dwell = build_dwell_data()
        hourly = build_hourly_data()
        summary = build_summary(hourly)

        return jsonify({
            "ready": True,
            "dwell_time": dwell,
            "hourly_occupancy": hourly,
            "summary": summary,
        })

    except (
        FileNotFoundError,
        ValueError,
        KeyError,
        json.JSONDecodeError
    ) as error:

        return jsonify({
            "ready": False,
            "error": str(error),
        }), 500


# =========================================================
# Health check API
# =========================================================

@app.route("/api/health")
def health():
    return jsonify({
        "status": "ok",
        "data_directory": str(DATA_DIR),
        "video_exists": VIDEO_PATH.exists(),
        "background_exists": BACKGROUND_PATH.exists(),
        "layout_exists": LAYOUT_PATH.exists(),
    })


# =========================================================
# Parking layout API
# =========================================================

@app.route("/api/parking-layout")
def parking_layout():
    try:
        layout = load_json(LAYOUT_PATH)

        return jsonify({
            "ready": True,
            "width": layout["image_size"][0],
            "height": layout["image_size"][1],
            "slots": layout["slots"],
            "image_url": "/api/parking-background",
        })

    except (
        FileNotFoundError,
        KeyError,
        json.JSONDecodeError
    ) as error:

        return jsonify({
            "ready": False,
            "error": str(error),
        }), 500


# =========================================================
# Parking background image API
# =========================================================

@app.route("/api/parking-background")
def parking_background():
    if not BACKGROUND_PATH.exists():
        return jsonify({
            "error": f"Background image not found: {BACKGROUND_PATH}"
        }), 404

    return send_file(
        BACKGROUND_PATH,
        mimetype="image/jpeg"
    )


# =========================================================
# Parking video API
# =========================================================

@app.route("/api/parking-video")
def parking_video():
    if not VIDEO_PATH.exists():
        return jsonify({
            "ready": False,
            "error": f"Video not found: {VIDEO_PATH}"
        }), 404

    return send_from_directory(
        VIDEO_DIR,
        VIDEO_PATH.name,
        mimetype="video/mp4",
        conditional=True
    )


# =========================================================
# Run Flask application
# =========================================================

if __name__ == "__main__":
    print("Parking Intelligence Dashboard")
    print("Project:", ROOT)
    print("Data directory:", DATA_DIR)
    print("Dashboard: http://127.0.0.1:8002")

    app.run(
        host="127.0.0.1",
        port=8002,
        debug=False
    )
