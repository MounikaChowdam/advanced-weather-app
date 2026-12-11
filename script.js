// Safe lookup: a missing id returns a throwaway element instead of null,
// so $("x").textContent = ... can never crash the app again.
const $ = (id) =>
  document.getElementById(id) ||
  (console.warn(`Missing element #${id}`), document.createElement("div"));
let busy = false,
  chartData = null,
  chartIndex = 0,
  currentGPS = null;

const weatherMap = {
  0: ["☀️", "Clear Sky"],
  1: ["🌤️", "Mainly Clear"],
  2: ["⛅", "Partly Cloudy"],
  3: ["☁️", "Overcast"],
  45: ["🌫️", "Fog"],
  48: ["🌫️", "Depositing Fog"],
  51: ["🌦️", "Light Drizzle"],
  53: ["🌦️", "Drizzle"],
  55: ["🌧️", "Heavy Drizzle"],
  56: ["🌦️", "Freezing Drizzle"],
  57: ["🌧️", "Freezing Drizzle"],
  61: ["🌧️", "Light Rain"],
  63: ["🌧️", "Rain"],
  65: ["🌧️", "Heavy Rain"],
  66: ["🌧️", "Freezing Rain"],
  67: ["🌧️", "Heavy Freezing Rain"],
  71: ["❄️", "Light Snow"],
  73: ["❄️", "Snow"],
  75: ["❄️", "Heavy Snow"],
  77: ["❄️", "Snow Grains"],
  80: ["🌦️", "Rain Showers"],
  81: ["🌧️", "Rain Showers"],
  82: ["⛈️", "Heavy Showers"],
  85: ["❄️", "Snow Showers"],
  86: ["❄️", "Heavy Snow Showers"],
  95: ["⛈️", "Thunderstorm"],
  96: ["⛈️", "Thunderstorm with Hail"],
  99: ["⛈️", "Heavy Thunderstorm"],
};

function condition(code) {
  return weatherMap[code] || ["🌤️", "Unknown"];
}

function timeFormat(value) {
  return new Date(value).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function dayFormat(value) {
  return new Date(value + "T12:00:00").toLocaleDateString([], {
    weekday: "short",
  });
}

function hideLoader() {
  $("loader").classList.add("hide");
}

function findHourIndex(times, currentTime) {
  const target = new Date(currentTime).getTime();
  let best = 0,
    diff = Infinity;
  times.forEach((t, i) => {
    const d = Math.abs(new Date(t).getTime() - target);
    if (d < diff) {
      diff = d;
      best = i;
    }
  });
  return best;
}

function calculateDistance(lat1, lon1, lat2, lon2) {
  const R = 6371,
    rad = (n) => (n * Math.PI) / 180;
  const dLat = rad(lat2 - lat1),
    dLon = rad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function getWeather(city = $("cityInput").value.trim(), coords = null) {
  if (busy) return;
  if (!city && !coords) {
    $("message").textContent = "Please enter a city name.";
    return;
  }

  busy = true;
  $("message").textContent = "";
  document.body.classList.add("is-loading");
  if (!window.__loaded) $("loader").classList.remove("hide");
  $("loaderText").textContent = "Analyzing weather conditions...";
  $("searchBtn").disabled = true;

  try {
    let place,
      revP = null;

    if (coords) {
      place = {
        name: "Your Current Location",
        country: "",
        latitude: coords.latitude,
        longitude: coords.longitude,
      };
      place.isGPS = true;
      revP = reverseGeo(coords); // runs in parallel with the forecast
    } else {
      const r = await fetch(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
      );
      if (!r.ok) throw Error("City search failed.");
      const gd = await r.json();
      if (!gd.results?.length) throw Error("City not found. Check spelling.");
      place = gd.results[0];
    }

    $("loaderText").textContent = `Loading weather for ${place.name}...`;

    const params = new URLSearchParams({
      latitude: place.latitude,
      longitude: place.longitude,
      current:
        "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m,wind_gusts_10m",
      hourly: "temperature_2m,visibility,uv_index,precipitation_probability",
      daily:
        "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,precipitation_sum",
      timezone: "auto",
      forecast_days: "5",
      wind_speed_unit: "kmh",
    });

    const r = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`);
    if (!r.ok) throw Error("Weather service unavailable.");
    const d = await r.json(),
      c = d.current,
      h = d.hourly,
      day = d.daily;
    if (revP) Object.assign(place, await revP);
    const [icon, desc] = condition(c.weather_code);

    $("cityName").textContent =
      `${place.name}${place.country_code ? ", " + place.country_code : place.country ? ", " + place.country : ""}`;
    $("dateTime").textContent = new Date(c.time).toLocaleString();
    $("weatherIcon").textContent = icon;
    $("description").textContent = desc;
    $("temperature").textContent = `${Math.round(c.temperature_2m)}°`;
    $("feelsLike").textContent = `${Math.round(c.apparent_temperature)}°C`;
    $("humidity").textContent = `${c.relative_humidity_2m}%`;
    $("wind").textContent = `${c.wind_speed_10m} km/h`;
    $("pressure").textContent = `${Math.round(c.surface_pressure)} hPa`;
    $("clouds").textContent = `${c.cloud_cover}%`;
    $("windDir").textContent = `${c.wind_direction_10m}°`;
    $("gusts").textContent = `${c.wind_gusts_10m} km/h`;

    chartIndex = findHourIndex(h.time, c.time);
    $("visibility").textContent =
      `${(h.visibility[chartIndex] / 1000).toFixed(1)} km`;
    $("uv").textContent = h.uv_index[chartIndex]?.toFixed(1) ?? "--";

    $("minTemp").textContent = `${Math.round(day.temperature_2m_min[0])}°C`;
    $("maxTemp").textContent = `${Math.round(day.temperature_2m_max[0])}°C`;
    $("rainChance").textContent = `${day.precipitation_probability_max[0]}%`;
    $("rainfall").textContent = `${day.precipitation_sum[0]} mm`;
    $("sunrise").textContent = timeFormat(day.sunrise[0]);
    $("sunset").textContent = timeFormat(day.sunset[0]);
    $("daylight").textContent =
      `${((new Date(day.sunset[0]) - new Date(day.sunrise[0])) / 3600000).toFixed(1)} hrs`;

    $("forecast").innerHTML = day.time
      .map((date, i) => {
        const [ico, txt] = condition(day.weather_code[i]);
        return `<div class="forecast-card"><p>${dayFormat(date)}</p><div class="f-icon">${ico}</div><p class="f-desc">${txt}</p><b>${Math.round(day.temperature_2m_max[i])}°</b><small>${Math.round(day.temperature_2m_min[i])}°</small></div>`;
      })
      .join("");

    chartData = h;
    afterRender(d, place);
    $("weatherResult").classList.remove("hidden");
    requestAnimationFrame(drawChart);

    $("cityInput").value = coords ? "" : place.name;
    saveHistory(place.name);

    hideLoader();
    Promise.allSettled([
      updateIntel(place, c),
      updateAirQuality(place, c.time),
    ]);
    generateAlerts({ ...c, uv_index: h.uv_index[chartIndex] }, day);

    $("message").textContent = "";
  } catch (e) {
    $("message").textContent = "⚠️ " + e.message;
    console.error(e);
  } finally {
    busy = false;
    $("searchBtn").disabled = false;
    hideLoader();
    document.body.classList.remove("is-loading");
  }
}

// DISTANCE + WEATHER COMPARISON

async function updateIntel(place, current) {
  $("searchedLocation").textContent = place.name;
  $("searchedCoords").textContent =
    `${place.latitude.toFixed(4)}, ${place.longitude.toFixed(4)}`;
  $("searchTemp").textContent = `${Math.round(current.temperature_2m)}°C`;
  $("searchWeather").textContent = condition(current.weather_code)[1];
  $("searchHumidity").textContent = `${current.relative_humidity_2m}%`;

  if (!currentGPS) {
    $("distance").textContent = "-- km";
    $("distanceInfo").textContent = "Allow GPS to compare";
    $("gpsLocation").textContent = "GPS permission needed";
    $("localTemp").textContent = "--°C";
    $("localWeather").textContent = "Location unavailable";
    $("localHumidity").textContent = "--%";
    $("tempDifference").textContent = "--°C";
    $("compareMessage").textContent = "Enable GPS to compare local weather.";
    return;
  }

  const distance = calculateDistance(
    currentGPS.latitude,
    currentGPS.longitude,
    place.latitude,
    place.longitude,
  );
  $("distance").textContent = `${distance.toFixed(1)} km`;
  $("distanceInfo").textContent =
    `Straight-line · GPS accuracy ±${Math.round(currentGPS.accuracy || 0)} m`;
  $("gpsCoords").textContent =
    `${currentGPS.latitude.toFixed(4)}, ${currentGPS.longitude.toFixed(4)}`;

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${currentGPS.latitude}&longitude=${currentGPS.longitude}&current=temperature_2m,relative_humidity_2m,weather_code&timezone=auto`;
    const r = await fetch(url);
    if (!r.ok) throw Error("Local weather unavailable");
    const d = await r.json(),
      local = d.current;

    $("localTemp").textContent = `${Math.round(local.temperature_2m)}°C`;
    $("localWeather").textContent = condition(local.weather_code)[1];
    $("localHumidity").textContent = `${local.relative_humidity_2m}%`;

    const diff = current.temperature_2m - local.temperature_2m;
    $("tempDifference").textContent = `${Math.abs(diff).toFixed(1)}°C`;
    $("compareMessage").textContent =
      diff > 0
        ? "Searched city is warmer than your location."
        : diff < 0
          ? "Searched city is cooler than your location."
          : "Both locations have similar temperatures.";
  } catch (e) {
    $("localWeather").textContent = "Local weather unavailable";
  }
}

// AIR QUALITY

async function updateAirQuality(place, currentTime) {
  try {
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${place.latitude}&longitude=${place.longitude}&hourly=us_aqi,pm2_5,pm10&timezone=auto&forecast_days=1`;
    const r = await fetch(url);
    if (!r.ok) throw Error("Air quality unavailable");
    const d = await r.json(),
      h = d.hourly;
    const i = findHourIndex(h.time, currentTime);
    const aqi = h.us_aqi[i],
      pm25 = h.pm2_5[i],
      pm10 = h.pm10[i];

    $("aqi").textContent = aqi != null ? Math.round(aqi) : "--";
    $("pm25").textContent = pm25 != null ? `${pm25.toFixed(1)} μg/m³` : "--";
    $("pm10").textContent = pm10 != null ? `${pm10.toFixed(1)} μg/m³` : "--";

    let status = "Good",
      advice = "Air quality is good.",
      color = "#69ffc2";
    if (aqi > 300) {
      status = "Hazardous";
      advice = "Air quality is very poor. Reduce prolonged outdoor activity.";
      color = "#ff6b8b";
    } else if (aqi > 200) {
      status = "Very Unhealthy";
      advice = "Sensitive people should limit prolonged outdoor activity.";
      color = "#ff8a72";
    } else if (aqi > 150) {
      status = "Unhealthy";
      advice = "Consider limiting strenuous outdoor activity.";
      color = "#ffb45e";
    } else if (aqi > 100) {
      status = "Poor";
      advice = "Sensitive groups may experience discomfort.";
      color = "#ffd36b";
    } else if (aqi > 50) {
      status = "Moderate";
      advice = "Air quality is acceptable for most people.";
      color = "#a5e98a";
    }

    $("aqiStatus").textContent = status;
    $("aqiStatus").style.color = color;
    $("airAdvice").textContent = advice;
    $("aqiCircle").style.borderColor = color;
    $("aqiMarker").style.left = Math.min(aqi || 0, 300) / 3 + "%";
    countUp("aqi");
  } catch (e) {
    $("aqi").textContent = "--";
    $("aqiStatus").textContent = "Air quality unavailable";
    $("airAdvice").textContent = "Could not retrieve air quality data.";
  }
}

// SMART WEATHER ALERTS

function generateAlerts(c, day) {
  const alerts = [];
  const temp = c.temperature_2m,
    wind = c.wind_speed_10m,
    humidity = c.relative_humidity_2m;
  const rain = day.precipitation_probability_max[0];

  if (temp >= 38)
    alerts.push([
      "🌡️ Very hot conditions. Stay hydrated and avoid prolonged heat exposure.",
      "warning",
    ]);
  else if (temp <= 10)
    alerts.push([
      "❄️ Cold conditions. Wear suitable warm clothing.",
      "warning",
    ]);
  else
    alerts.push([
      "🌤️ Temperature conditions are within a typical comfortable range.",
      "good",
    ]);

  if (wind >= 40)
    alerts.push(["💨 Strong winds detected. Take care outdoors.", "warning"]);
  if (humidity >= 85)
    alerts.push([
      "💧 High humidity. It may feel warmer and less comfortable.",
      "warning",
    ]);
  if (rain >= 60)
    alerts.push([
      "🌧️ High chance of rain. Consider carrying an umbrella.",
      "warning",
    ]);
  if (c.weather_code >= 95)
    alerts.push([
      "⛈️ Thunderstorm conditions. Follow local weather guidance.",
      "warning",
    ]);
  if (c.uv_index !== undefined && c.uv_index >= 6)
    alerts.push([
      "☀️ High UV index. Sun protection is recommended.",
      "warning",
    ]);

  $("alerts").replaceChildren(
    ...alerts.map(([text, type]) => {
      const div = document.createElement("div");
      div.className = `alert-item ${type}`;
      div.textContent = text;
      return div;
    }),
  );
}

// TEMPERATURE CHART

function drawChart() {
  if (!chartData) return;
  const canvas = $("tempChart"),
    ctx = canvas.getContext("2d"),
    rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  const scale = window.devicePixelRatio || 1;
  canvas.width = rect.width * scale;
  canvas.height = rect.height * scale;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  const w = rect.width,
    h = rect.height;
  const values = chartData.temperature_2m.slice(chartIndex, chartIndex + 24);
  const times = chartData.time.slice(chartIndex, chartIndex + 24);
  if (values.length < 2) return;

  const min = Math.floor(Math.min(...values) - 2),
    max = Math.ceil(Math.max(...values) + 2);
  const left = 35,
    right = 10,
    top = 15,
    bottom = 25,
    chartW = w - left - right,
    chartH = h - top - bottom;
  const points = values.map((v, i) => ({
    x: left + (i * chartW) / (values.length - 1),
    y: top + ((max - v) * chartH) / (max - min),
  }));

  chartPts = points;
  chartMeta = { values, times };
  ctx.font = "10px Segoe UI";
  ctx.strokeStyle = "#263a60";
  ctx.fillStyle = "#8da7cd";

  for (let i = 0; i < 4; i++) {
    const y = top + (i * chartH) / 3;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(w - right, y);
    ctx.stroke();
    ctx.fillText(`${Math.round(max - (i * (max - min)) / 3)}°`, 2, y - 4);
  }

  const grad = ctx.createLinearGradient(0, top, 0, h);
  grad.addColorStop(0, "#4baaff55");
  grad.addColorStop(1, "#4baaff00");
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  points.forEach((p) => ctx.lineTo(p.x, p.y));
  ctx.lineTo(points.at(-1).x, h - bottom);
  ctx.lineTo(points[0].x, h - bottom);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.strokeStyle = "#5cc7ff";
  ctx.lineWidth = 3;
  ctx.stroke();

  points.forEach((p, i) => {
    if (i % 4 === 0) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, 3, 0, Math.PI * 2);
      ctx.fillStyle = "#fff";
      ctx.fill();
      ctx.fillStyle = "#8da7cd";
      ctx.fillText(timeFormat(times[i]), p.x - 16, h - 5);
    }
  });
}

// RECENT SEARCHES

function saveHistory(city) {
  let history = JSON.parse(localStorage.getItem("weatherHistory") || "[]");
  history = [
    city,
    ...history.filter((c) => c.toLowerCase() !== city.toLowerCase()),
  ].slice(0, 5);
  localStorage.setItem("weatherHistory", JSON.stringify(history));
  renderHistory();
}

function renderHistory() {
  const history = JSON.parse(localStorage.getItem("weatherHistory") || "[]");
  $("history").replaceChildren(
    ...history.map((city) => {
      const btn = document.createElement("button");
      btn.textContent = city + " ↗";
      btn.addEventListener("click", () => getWeather(city));
      return btn;
    }),
  );
}

function clearHistory() {
  localStorage.removeItem("weatherHistory");
  renderHistory();
}

// GPS LOCATION

function getLocationWeather() {
  if (!navigator.geolocation) {
    $("message").textContent = "GPS is not supported by your browser.";
    return;
  }

  $("message").textContent = "📍 Finding your exact location...";
  document.querySelector(".location-btn").classList.add("locating");

  navigator.geolocation.getCurrentPosition(
    (p) => {
      currentGPS = {
        latitude: p.coords.latitude,
        longitude: p.coords.longitude,
        accuracy: p.coords.accuracy,
      };
      $("gpsLocation").textContent = "Your Current Location";
      $("gpsCoords").textContent =
        `${currentGPS.latitude.toFixed(4)}, ${currentGPS.longitude.toFixed(4)}`;
      getWeather("", currentGPS);
    },
    (e) => {
      $("message").textContent =
        "Location permission denied. Search a city manually.";
      $("gpsLocation").textContent = "GPS unavailable";
      $("distanceInfo").textContent = "Enable location access";
      hideLoader();
      document.querySelector(".location-btn").classList.remove("locating");
      if (!window.__loaded) {
        const last = JSON.parse(
          localStorage.getItem("weatherHistory") || "[]",
        )[0];
        $("cityInput").value = last || "Proddatur";
        getWeather();
      }
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
  );
}

// SEARCH

$("cityInput").addEventListener("keydown", (e) => {
  if (e.key === "Enter") getWeather();
});

window.addEventListener("resize", () => requestAnimationFrame(drawChart));
renderHistory();

// AUTOMATIC GPS ON START

window.addEventListener("load", () => {
  getLocationWeather(); // start immediately, no delay
});

/* =========================================================
   ENHANCEMENTS: sky effects, count-up, tilt, day selector,
   chart hover, wind compass
   ========================================================= */
let chartPts = [],
  chartMeta = null,
  lastD = null,
  todayIdx = 0;
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

function compass(deg) {
  return [
    "N",
    "NNE",
    "NE",
    "ENE",
    "E",
    "ESE",
    "SE",
    "SSE",
    "S",
    "SSW",
    "SW",
    "WSW",
    "W",
    "WNW",
    "NW",
    "NNW",
  ][Math.round(deg / 22.5) % 16];
}

function afterRender(d, place = {}) {
  window.__loaded = true;
  enhancePlace(d, place);
  lastD = d;
  todayIdx = chartIndex;
  const c = d.current;
  setSky(c.weather_code, c.is_day);
  $("windDir").textContent =
    `${compass(c.wind_direction_10m)} ${c.wind_direction_10m}°`;
  $("windArrow").style.transform = `rotate(${c.wind_direction_10m + 180}deg)`;
  showDay(0, false);
  [
    "temperature",
    "humidity",
    "wind",
    "pressure",
    "clouds",
    "gusts",
    "uv",
    "visibility",
  ].forEach(countUp);
}

// Tap a forecast card: highlights, sun cycle and hourly chart switch to that day
function showDay(i, redraw = true) {
  const day = lastD.daily;
  document
    .querySelectorAll(".forecast-card")
    .forEach((el, k) => el.classList.toggle("active", k === i));
  $("hlTitle").textContent = i
    ? new Date(day.time[i] + "T12:00:00").toLocaleDateString([], {
        weekday: "long",
      }) + "'s Highlights"
    : "Today's Highlights";
  $("minTemp").textContent = `${Math.round(day.temperature_2m_min[i])}°C`;
  $("maxTemp").textContent = `${Math.round(day.temperature_2m_max[i])}°C`;
  $("rainChance").textContent = `${day.precipitation_probability_max[i]}%`;
  $("rainfall").textContent = `${day.precipitation_sum[i]} mm`;
  $("sunrise").textContent = timeFormat(day.sunrise[i]);
  $("sunset").textContent = timeFormat(day.sunset[i]);
  const sr = Date.parse(day.sunrise[i] + "Z"),
    ss = Date.parse(day.sunset[i] + "Z");
  $("daylight").textContent = `${((ss - sr) / 3600000).toFixed(1)} hrs`;
  const now = Date.now() + lastD.utc_offset_seconds * 1000;
  const f = i === 0 ? Math.min(Math.max((now - sr) / (ss - sr), 0), 1) : 0.5;
  const dot = document.querySelector(".sun-track span");
  if (dot) dot.style.left = f * 100 + "%";
  chartIndex = i ? i * 24 : todayIdx;
  const sub = document.querySelector(".chart-panel .panel-title p");
  if (sub)
    sub.textContent = i
      ? "Hourly forecast · Full day"
      : "Hourly forecast · Next 24 hours";
  if (redraw) {
    drawChart();
    ["minTemp", "maxTemp", "rainChance", "rainfall"].forEach(countUp);
  }
}
$("forecast").addEventListener("click", (e) => {
  const card = e.target.closest(".forecast-card");
  if (card && lastD) showDay([...card.parentNode.children].indexOf(card));
});

// Numbers roll up from 0 when data arrives
function countUp(id) {
  const el = $(id),
    text = el.textContent,
    m = text.match(/-?\d+(\.\d+)?/);
  if (!m || reduceMotion) return;
  const to = parseFloat(m[0]),
    dec = m[1] ? m[1].length - 1 : 0,
    t0 = performance.now();
  (function step(t) {
    const p = Math.min((t - t0) / 800, 1),
      e = 1 - (1 - p) ** 3;
    el.textContent = text.replace(m[0], (to * e).toFixed(dec));
    if (p < 1) requestAnimationFrame(step);
  })(t0);
}

// Chart: hover/touch crosshair with tooltip
const tc = $("tempChart");
tc.addEventListener("pointermove", (e) => {
  if (!chartPts.length) return;
  const r = tc.getBoundingClientRect(),
    x = e.clientX - r.left;
  let b = 0;
  chartPts.forEach((p, i) => {
    if (Math.abs(p.x - x) < Math.abs(chartPts[b].x - x)) b = i;
  });
  drawChart();
  const p = chartPts[b],
    ctx = tc.getContext("2d");
  ctx.strokeStyle = "#ffffff40";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(p.x, 15);
  ctx.lineTo(p.x, r.height - 25);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(p.x, p.y, 6, 0, 6.283);
  ctx.fillStyle = "#5cc7ff";
  ctx.fill();
  const label = `${timeFormat(chartMeta.times[b])}  ${chartMeta.values[b]}°C`;
  ctx.font = "600 11px Segoe UI";
  const w = ctx.measureText(label).width + 16,
    tx = Math.min(Math.max(p.x - w / 2, 4), r.width - w - 4);
  ctx.fillStyle = "#1b2f5c";
  ctx.fillRect(tx, 0, w, 20);
  ctx.fillStyle = "#fff";
  ctx.fillText(label, tx + 8, 14);
});
tc.addEventListener("pointerleave", () => drawChart());

// Cards: 3D tilt + cursor spotlight
document.addEventListener("pointermove", (e) => {
  mouseX = e.clientX / innerWidth;
  const p = e.target.closest?.(".panel");
  if (!p || e.pointerType === "touch" || reduceMotion) return;
  const r = p.getBoundingClientRect(),
    x = (e.clientX - r.left) / r.width,
    y = (e.clientY - r.top) / r.height;
  p.style.setProperty("--mx", x * 100 + "%");
  p.style.setProperty("--my", y * 100 + "%");
  p.style.setProperty("--rx", ((0.5 - y) * 5).toFixed(2) + "deg");
  p.style.setProperty("--ry", ((x - 0.5) * 6).toFixed(2) + "deg");
});
document.addEventListener("mouseout", (e) => {
  const p = e.target.closest?.(".panel");
  if (p && !p.contains(e.relatedTarget)) {
    p.style.setProperty("--rx", "0deg");
    p.style.setProperty("--ry", "0deg");
  }
});

// Live sky: rain, snow, stars, sun motes, clouds, lightning
const sky = $("sky"),
  sx = sky.getContext ? sky.getContext("2d") : null;
let skyMode = "clouds",
  parts = [],
  flash = 0,
  mouseX = 0.5;
function setSky(code, isDay) {
  skyMode =
    code >= 95
      ? "storm"
      : [71, 73, 75, 77, 85, 86].includes(code)
        ? "snow"
        : (code >= 51 && code <= 67) || (code >= 80 && code <= 82)
          ? "rain"
          : code === 45 || code === 48
            ? "fog"
            : code >= 2 && code <= 3
              ? "clouds"
              : isDay
                ? "sun"
                : "stars";
  $("weatherIcon").dataset.mode = skyMode;
  seedSky();
}
function seedSky() {
  if (!sx) return;
  const W = (sky.width = innerWidth),
    H = (sky.height = innerHeight);
  const n = {
    rain: 140,
    storm: 200,
    snow: 90,
    stars: 110,
    sun: 40,
    clouds: 7,
    fog: 6,
  }[skyMode];
  parts = Array.from(
    { length: Math.round(n * (innerWidth < 700 ? 0.5 : 1)) },
    () => ({
      x: Math.random() * W,
      y: Math.random() * H,
      z: Math.random() * 0.8 + 0.2,
      p: Math.random() * 6.28,
    }),
  );
}
function skyLoop(t) {
  const W = sky.width,
    H = sky.height;
  sx.clearRect(0, 0, W, H);
  const wind = (mouseX - 0.5) * 6;
  parts.forEach((q) => {
    if (skyMode === "rain" || skyMode === "storm") {
      q.y += 14 * q.z;
      q.x += wind + 2;
      sx.strokeStyle = `rgba(140,190,255,${0.2 + q.z * 0.3})`;
      sx.lineWidth = q.z * 1.4;
      sx.beginPath();
      sx.moveTo(q.x, q.y);
      sx.lineTo(q.x - wind - 2, q.y - 14 * q.z);
      sx.stroke();
    } else if (skyMode === "snow") {
      q.y += 1 + q.z * 1.6;
      q.x += Math.sin(t / 900 + q.p) * 0.6 + wind * 0.2;
      sx.fillStyle = `rgba(255,255,255,${0.4 + q.z * 0.5})`;
      sx.beginPath();
      sx.arc(q.x, q.y, 1 + q.z * 2.2, 0, 6.283);
      sx.fill();
    } else if (skyMode === "stars") {
      sx.fillStyle = `rgba(210,225,255,${0.2 + 0.8 * Math.abs(Math.sin(t / 700 + q.p))})`;
      sx.fillRect(q.x, q.y, q.z * 2, q.z * 2);
    } else if (skyMode === "sun") {
      q.y -= 0.3 * q.z;
      q.x += Math.sin(t / 1500 + q.p) * 0.3;
      sx.fillStyle = `rgba(255,214,120,${0.15 + q.z * 0.3})`;
      sx.beginPath();
      sx.arc(q.x, q.y, q.z * 2.5, 0, 6.283);
      sx.fill();
    } else {
      q.x += 0.15 * q.z;
      const r = 160 + q.z * 160,
        g = sx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
      g.addColorStop(0, `rgba(170,190,230,${skyMode === "fog" ? 0.1 : 0.07})`);
      g.addColorStop(1, "rgba(170,190,230,0)");
      sx.fillStyle = g;
      sx.fillRect(q.x - r, q.y - r, r * 2, r * 2);
    }
    if (q.y > H + 20) {
      q.y = -20;
      q.x = Math.random() * W;
    }
    if (q.y < -20) q.y = H + 20;
    if (q.x > W + 200) q.x = -200;
    if (q.x < -50 && skyMode !== "clouds" && skyMode !== "fog") q.x = W + 20;
  });
  if (skyMode === "sun") {
    const g = sx.createRadialGradient(
      W * 0.9,
      0,
      0,
      W * 0.9,
      0,
      420 + Math.sin(t / 1200) * 30,
    );
    g.addColorStop(0, "rgba(255,200,90,0.22)");
    g.addColorStop(1, "rgba(255,200,90,0)");
    sx.fillStyle = g;
    sx.fillRect(0, 0, W, H);
  }
  if (skyMode === "storm") {
    if (Math.random() < 0.004) flash = 1;
    if (flash > 0) {
      sx.fillStyle = `rgba(200,220,255,${flash * 0.18})`;
      sx.fillRect(0, 0, W, H);
      flash -= 0.05;
    }
  }
  requestAnimationFrame(skyLoop);
}
if (sx && !reduceMotion) {
  seedSky();
  requestAnimationFrame(skyLoop);
}
window.addEventListener("resize", seedSky);

/* =========================================================
   v3: exact location, live clock, reveal + effects
   ========================================================= */
// Area-level address from the GPS fix (OpenStreetMap, falls back to BigDataCloud)
async function reverseGeo({ latitude: lat, longitude: lon }) {
  const get = (url) => {
    const c = new AbortController();
    setTimeout(() => c.abort(), 2500);
    return fetch(url, { signal: c.signal }).then((r) =>
      r.ok ? r.json() : Promise.reject(),
    );
  };
  try {
    const a =
      (
        await get(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=16&addressdetails=1&lat=${lat}&lon=${lon}`,
        )
      ).address || {};
    const name =
      a.neighbourhood ||
      a.suburb ||
      a.village ||
      a.town ||
      a.city_district ||
      a.city ||
      a.county ||
      "Your Location";
    const area = [
      a.city || a.town || a.state_district || a.county,
      a.state,
    ].filter((x) => x && x !== name);
    return { name, country: area.join(", ") || a.country || "" };
  } catch {
    try {
      const r = await get(
        `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=en`,
      );
      return {
        name: r.locality || r.city || "Your Location",
        country: [r.city !== r.locality ? r.city : "", r.principalSubdivision]
          .filter(Boolean)
          .join(", "),
      };
    } catch {
      return {};
    }
  }
}

const io = new IntersectionObserver(
  (es) =>
    es.forEach((en) => {
      if (en.isIntersecting) {
        en.target.classList.add("in");
        io.unobserve(en.target);
      }
    }),
  { threshold: 0.08 },
);

let clockT;
function typeText(el, text) {
  if (reduceMotion) return;
  let i = 0;
  el.textContent = "";
  const t = setInterval(() => {
    el.textContent = text.slice(0, ++i);
    if (i >= text.length) clearInterval(t);
  }, 28);
}
function enhancePlace(d, place) {
  document.querySelector(".location-btn")?.classList.remove("locating");
  document.querySelector(".weather-badge").textContent = place.isGPS
    ? "📍 LIVE GPS"
    : "LIVE";
  const full = $("cityName").textContent;
  typeText($("cityName"), full);
  if (place.isGPS) $("gpsLocation").textContent = full;
  window.__last = place.isGPS ? ["", currentGPS] : [place.name, null];
  clearInterval(clockT);
  const tick = () =>
    ($("dateTime").textContent = new Date(
      Date.now() + d.utc_offset_seconds * 1000,
    ).toLocaleString([], {
      weekday: "long",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      timeZone: "UTC",
    }));
  tick();
  clockT = setInterval(tick, 1000);
  document.querySelectorAll(".panel,.section-title,.metric").forEach((el) => {
    el.classList.remove("in");
    el.classList.add("rv");
    io.observe(el);
  });
}
setInterval(() => {
  if (!busy && window.__last) getWeather(...window.__last);
}, 600000); // auto-refresh

// Button ripple + cursor glow
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b || reduceMotion) return;
  const r = b.getBoundingClientRect(),
    s = document.createElement("span");
  s.className = "ripple";
  s.style.cssText = `left:${e.clientX - r.left}px;top:${e.clientY - r.top}px`;
  b.appendChild(s);
  setTimeout(() => s.remove(), 600);
});
const glow = document.createElement("div");
glow.className = "cursor-glow";
document.body.appendChild(glow);
document.addEventListener(
  "pointermove",
  (e) =>
    (glow.style.transform = `translate(${e.clientX - 150}px,${e.clientY - 150}px)`),
);
