
let hourlyChart = null;
let selectedSlotElement = null;
let dwellData = {};

// ----------------------------------------
// Utility Functions
// ----------------------------------------

function formatNumber(value, digits = 1) {
    const number = Number(value);
    return Number.isFinite(number) ? number.toFixed(digits) : "--";
}

function setText(id, value) {
    const element = document.getElementById(id);

    if (element) {
        element.textContent = value;
    }
}

function getDwellValue(slotId) {
    return dwellData[String(slotId)] || dwellData[slotId] || {};
}

function getOccupiedMinutes(data) {
    return Number(data?.occupied_minutes) || 0;
}

function getEpisodeCount(data) {
    return Number(data?.episode_count ?? data?.episodes) || 0;
}

function getAverageDuration(data) {
    if (data?.average_episode_minutes !== undefined) {
        return Number(data.average_episode_minutes) || 0;
    }

    const episodes = getEpisodeCount(data);

    return episodes > 0
        ? getOccupiedMinutes(data) / episodes
        : 0;
}

function getMaximumDuration(data) {
    return Number(
        data?.max_episode_minutes ??
        data?.maximum_episode_minutes
    ) || 0;
}

// ----------------------------------------
// Summary Cards
// ----------------------------------------

function renderSummary(summary, dwell, hourlyData) {

    const totalSlots = Object.keys(dwell)
        .filter(key => /^\d+$/.test(key))
        .length;

    const totalFrames = summary.total_frames ?? "--";

    const peakOccupancy =
        Number(summary.peak_occupancy_percent) || 0;

    const peakTime = summary.peak_hour ?? "--";

    const hourlyRows = extractHourlyData(hourlyData);

    let weightedTotal = 0;
    let totalSamples = 0;

    hourlyRows.forEach(item => {

        const occupancy =
            Number(item.average_occupancy_percent);

        const samples = Number(item.sample_count) || 0;

        if (Number.isFinite(occupancy) && samples > 0) {
            weightedTotal += occupancy * samples;
            totalSamples += samples;
        }
    });

    const averageOccupancy = totalSamples > 0
        ? weightedTotal / totalSamples
        : Number(summary.average_occupancy_percent) || 0;

    setText("totalSlots", totalSlots);

    setText("totalFrames", totalFrames);

    setText(
        "averageOccupancy",
        formatNumber(averageOccupancy, 2) + "%"
    );

    setText(
        "peakOccupancy",
        formatNumber(peakOccupancy, 2) + "%"
    );

    setText(
        "peakTime",
        "Peak period: " + peakTime
    );
}

// ----------------------------------------
// Hourly Occupancy Chart
// ----------------------------------------

function extractHourlyData(data) {

    if (Array.isArray(data)) {
        return data;
    }

    if (Array.isArray(data?.hourly_occupancy)) {
        return data.hourly_occupancy;
    }

    if (Array.isArray(data?.hours)) {
        return data.hours;
    }

    if (Array.isArray(data?.data)) {
        return data.data;
    }

    if (data && typeof data === "object") {

        return Object.entries(data)
            .filter(([key, value]) =>
                !["metadata", "summary"].includes(key) &&
                (typeof value === "number" ||
                    typeof value === "object")
            )
            .map(([hour, value]) => {

                if (typeof value === "number") {
                    return {
                        hour,
                        occupancy_rate: value
                    };
                }

                return {
                    hour,
                    ...value
                };
            });
    }

    return [];
}

function getHourLabel(item, index) {

    return item.hour ??
        item.time ??
        item.timestamp ??
        item.label ??
        String(index);
}

function getOccupancyRate(item) {

    const percent =
        item.average_occupancy_percent ??
        item.occupancy_percent;

    if (percent !== undefined) {
        return Number(percent) || 0;
    }

    const rate =
        item.average_occupancy_rate ??
        item.occupancy_rate ??
        item.avg_occupancy_rate ??
        item.occupancy ??
        item.rate ??
        item.occupied_rate;

    if (rate === undefined) {
        return 0;
    }

    const number = Number(rate);

    return number >= 0 && number <= 1
        ? number * 100
        : number;
}

function renderHourlyChart(hourlyData) {

    const canvas = document.getElementById("hourlyChart");

    if (!canvas) {
        console.warn("Hourly chart canvas not found.");
        return;
    }

    if (typeof Chart === "undefined") {
        console.error("Chart.js is not loaded.");
        return;
    }

    const rows = extractHourlyData(hourlyData);

    const labels = rows.map(getHourLabel);
    const values = rows.map(getOccupancyRate);

    if (hourlyChart) {
        hourlyChart.destroy();
        hourlyChart = null;
    }

    hourlyChart = new Chart(canvas, {

        type: "line",

        data: {
            labels,

            datasets: [{
                label: "Occupancy Rate (%)",
                data: values,

                borderColor: "#60a5fa",
                backgroundColor: "rgba(96,165,250,0.15)",

                borderWidth: 3,
                fill: true,
                tension: 0.35,

                pointRadius: 4,
                pointHoverRadius: 7
            }]
        },

        options: {

            responsive: true,
            maintainAspectRatio: false,

            interaction: {
                intersect: false,
                mode: "index"
            },

            plugins: {

                legend: {
                    labels: {
                        color: "#edf2f7"
                    }
                },

                tooltip: {
                    callbacks: {
                        label: context =>
                            "Occupancy: " +
                            context.parsed.y.toFixed(1) + "%"
                    }
                }
            },

            scales: {

                x: {
                    ticks: {
                        color: "#94a3b8"
                    },

                    grid: {
                        color: "rgba(148,163,184,0.1)"
                    }
                },

                y: {

                    beginAtZero: true,
                    max: 100,

                    ticks: {
                        color: "#94a3b8",

                        callback: value =>
                            value + "%"
                    },

                    grid: {
                        color: "rgba(148,163,184,0.1)"
                    }
                }
            }
        }
    });
}

// ----------------------------------------
// Parking Slot Details
// ----------------------------------------

function renderSlotDetails(slotId, data) {

    const container = document.getElementById("slotDetails");

    if (!container) {
        console.warn("Slot details container not found.");
        return;
    }

    container.innerHTML = `
        <strong>Parking Slot ${slotId}</strong><br>

        Total Occupied Time:
        ${formatNumber(getOccupiedMinutes(data))} minutes<br>

        Occupancy Episodes:
        ${getEpisodeCount(data)}<br>

        Average Episode Duration:
        ${formatNumber(getAverageDuration(data))} minutes<br>

        Maximum Episode Duration:
        ${formatNumber(getMaximumDuration(data))} minutes
    `;
}

// ----------------------------------------
// Spatial Parking Heatmap
// ----------------------------------------

function getHeatColor(ratio) {

    const clamped = Math.max(0, Math.min(1, ratio));

    const hue = 120 * (1 - clamped);

    return `hsl(${hue}, 80%, 45%)`;
}

async function renderSpatialHeatmap(dwell) {

    const response = await fetch("/api/parking-layout");

    if (!response.ok) {
        throw new Error("Unable to load parking layout.");
    }

    const layout = await response.json();

    if (!layout.ready) {
        throw new Error(
            layout.error || "Parking layout not ready."
        );
    }

    const svg = document.getElementById("parkingMap");

    const polygonGroup =
        document.getElementById("parkingPolygons");

    if (!svg || !polygonGroup) {
        throw new Error(
            "Parking map SVG or polygon group not found."
        );
    }

    svg.setAttribute(
        "viewBox",
        `0 0 ${layout.width} ${layout.height}`
    );

    polygonGroup.innerHTML = "";

    dwellData = dwell;

    const slots = layout.slots || [];

    if (slots.length === 0) {
        throw new Error("No parking slots found in layout.");
    }

    const minutesList = slots.map(slot =>
        getOccupiedMinutes(getDwellValue(slot.id))
    );

    const maxMinutes = Math.max(1, ...minutesList);

    slots.forEach(slot => {

        const data = getDwellValue(slot.id);

        const minutes = getOccupiedMinutes(data);

        const ratio = minutes / maxMinutes;

        const polygon = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "polygon"
        );

        const points = slot.polygon
            .map(point => `${point[0]},${point[1]}`)
            .join(" ");

        polygon.setAttribute("points", points);

        polygon.setAttribute(
            "fill",
            getHeatColor(ratio)
        );

        polygon.setAttribute("class", "slot-polygon");

        polygon.dataset.slotId = slot.id;

        const title = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "title"
        );

        title.textContent =
            `Slot ${slot.id} | ${formatNumber(minutes)} minutes`;

        polygon.appendChild(title);

        polygon.addEventListener("mouseenter", () => {
            renderSlotDetails(slot.id, data);
        });

        polygon.addEventListener("click", () => {

            if (selectedSlotElement) {
                selectedSlotElement.classList.remove("selected");
            }

            polygon.classList.add("selected");

            selectedSlotElement = polygon;

            renderSlotDetails(slot.id, data);
        });

        polygonGroup.appendChild(polygon);
    });

    setText(
        "slotDetails",
        `Loaded ${slots.length} parking slots. Select a slot to view details.`
    );

    console.log(
        `Spatial heatmap loaded: ${slots.length} parking slots.`
    );
}

// ----------------------------------------
// Dwell Time Table
// ----------------------------------------

function renderDwellTable(dwell) {

    const tbody = document.getElementById("dwellTable");

    if (!tbody) {
        console.warn("Dwell table element not found.");
        return;
    }

    tbody.innerHTML = "";

    const entries = Object.entries(dwell)
        .filter(([key, value]) =>
            /^\d+$/.test(key) &&
            value &&
            typeof value === "object"
        )
        .sort((a, b) => Number(a[0]) - Number(b[0]));

    if (entries.length === 0) {

        tbody.innerHTML = `
            <tr>
                <td colspan="5">
                    No dwell time data available.
                </td>
            </tr>
        `;

        return;
    }

    entries.forEach(([slotId, data]) => {

        const row = document.createElement("tr");

        const values = [
            `Slot ${slotId}`,
            `${formatNumber(getOccupiedMinutes(data))} min`,
            getEpisodeCount(data),
            `${formatNumber(getAverageDuration(data))} min`,
            `${formatNumber(getMaximumDuration(data))} min`
        ];

        values.forEach(value => {

            const cell = document.createElement("td");

            cell.textContent = value;

            row.appendChild(cell);
        });

        tbody.appendChild(row);
    });
}

// ----------------------------------------
// Main Dashboard Loader
// ----------------------------------------

async function loadDashboard() {

    const status = document.getElementById("systemStatus");

    try {

        setText("systemStatus", "Loading data...");

        const response = await fetch("/api/analytics");

        if (!response.ok) {
            throw new Error(
                `Analytics API request failed: HTTP ${response.status}`
            );
        }

        const result = await response.json();

        if (!result.ready) {
            throw new Error(
                result.error || "Data not ready."
            );
        }

        const dwell = result.dwell_time || {};

        const hourly = result.hourly_occupancy || {};

        const summary = result.summary || {};

        dwellData = dwell;

        // Render dashboard components

        renderSummary(summary, dwell, hourly);

        renderHourlyChart(hourly);

        renderDwellTable(dwell);

        await renderSpatialHeatmap(dwell);

        setText("systemStatus", "System Online");

        console.log("Dashboard loaded successfully.");

    } catch (error) {

        console.error("Dashboard loading error:", error);

        setText("systemStatus", "Data Loading Error");

        const slotDetails =
            document.getElementById("slotDetails");

        if (slotDetails) {
            slotDetails.textContent =
                "Error: " + error.message;
        }
    }
}

// ----------------------------------------
// Initialize
// ----------------------------------------

document.addEventListener("DOMContentLoaded", () => {

    loadDashboard();

});
