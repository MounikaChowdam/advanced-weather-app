const apiKey = "YOUR_API_KEY";


async function getWeather() {

    const city =
        document
        .getElementById("cityInput")
        .value
        .trim();


    const message =
        document.getElementById("message");


    const result =
        document.getElementById("weatherResult");


    if (city === "") {

        message.textContent =
            "⚠️ Please enter a city name.";

        result.classList.add("hidden");

        return;
    }


    message.textContent =
        "🔄 Getting weather...";


    const url =
        `https://api.openweathermap.org/data/2.5/weather?q=${encodeURIComponent(city)}&appid=${apiKey}&units=metric`;


    try {

        const response =
            await fetch(url);


        const data =
            await response.json();


        if (!response.ok) {

            message.textContent =
                "❌ City not found.";

            result.classList.add("hidden");

            return;
        }


        message.textContent = "";


        // WEATHER

        const weather =
            data.weather[0].main;


        let icon = "🌤️";


        if (weather === "Clear")
            icon = "☀️";

        else if (weather === "Clouds")
            icon = "☁️";

        else if (weather === "Rain")
            icon = "🌧️";

        else if (weather === "Drizzle")
            icon = "🌦️";

        else if (weather === "Thunderstorm")
            icon = "⛈️";

        else if (weather === "Snow")
            icon = "❄️";

        else if (
            weather === "Mist" ||
            weather === "Fog" ||
            weather === "Haze"
        )
            icon = "🌫️";


        // DATE

        const now =
            new Date();


        // SUNRISE

        const sunrise =
            new Date(
                data.sys.sunrise * 1000
            );


        // SUNSET

        const sunset =
            new Date(
                data.sys.sunset * 1000
            );


        // DISPLAY

        document
            .getElementById("cityName")
            .textContent =
            `${data.name}, ${data.sys.country}`;


        document
            .getElementById("dateTime")
            .textContent =
            now.toLocaleString();


        document
            .getElementById("weatherIcon")
            .textContent =
            icon;


        document
            .getElementById("temperature")
            .textContent =
            `${Math.round(data.main.temp)}°C`;


        document
            .getElementById("description")
            .textContent =
            data.weather[0].description;


        document
            .getElementById("feelsLike")
            .textContent =
            `${Math.round(data.main.feels_like)}°C`;


        document
            .getElementById("humidity")
            .textContent =
            `${data.main.humidity}%`;


        document
            .getElementById("wind")
            .textContent =
            `${data.wind.speed} m/s`;


        document
            .getElementById("pressure")
            .textContent =
            `${data.main.pressure} hPa`;


        document
            .getElementById("visibility")
            .textContent =
            `${(data.visibility / 1000).toFixed(1)} km`;


        document
            .getElementById("clouds")
            .textContent =
            `${data.clouds.all}%`;


        document
            .getElementById("sunrise")
            .textContent =
            sunrise.toLocaleTimeString();


        document
            .getElementById("sunset")
            .textContent =
            sunset.toLocaleTimeString();


        result.classList.remove("hidden");

    }


    catch (error) {

        console.error(error);

        message.textContent =
            "❌ Internet connection problem.";

        result.classList.add("hidden");
    }
}


// ENTER KEY

document
    .getElementById("cityInput")
    .addEventListener(
        "keydown",
        function(event) {

            if (event.key === "Enter") {

                getWeather();

            }

        }
    );