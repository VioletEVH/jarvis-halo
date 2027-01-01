"""Weather for a user-specified city. No geolocation or persistent storage."""

from datetime import date, datetime
from functools import lru_cache
from http.client import HTTPException
import json
import math
import re
from time import monotonic
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen


SEARCH = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST = "https://api.open-meteo.com/v1/forecast"
# Both requests can spend several seconds establishing HTTPS via the system proxy.
REQUEST_TIMEOUT = 12
# WMO interpretation: https://open-meteo.com/en/docs#weathervariables
CONDITIONS = {
    0: "晴", 1: "少云", 2: "多云", 3: "阴", 45: "雾", 48: "雾凇",
    51: "微量细雨", 53: "细雨", 55: "绵密细雨", 56: "轻微冻细雨", 57: "冻细雨",
    61: "小雨", 63: "中雨", 65: "大雨", 66: "轻冻雨", 67: "强冻雨",
    71: "小雪", 73: "中雪", 75: "大雪", 77: "雪粒", 80: "小阵雨", 81: "阵雨",
    82: "强阵雨", 85: "小阵雪", 86: "强阵雪", 95: "雷雨", 96: "雷雨伴小冰雹",
    97: "强雷雨", 99: "雷雨伴大冰雹",
}


def _request(endpoint, **params):
    url = endpoint + "?" + urlencode(params, safe=",")
    with urlopen(Request(url, headers={"User-Agent": "JarvisHalo/1.0"}), timeout=REQUEST_TIMEOUT) as response:
        data = json.loads(response.read(64_000))
    if not isinstance(data, dict) or data.get("error"):
        raise ValueError()
    return data


@lru_cache(maxsize=32)
def _locate(name):
    results = _request(SEARCH, name=name, count=5, language="zh", format="json").get("results")
    if not results:
        return None
    # Results are ranked by the geocoder. An English search can return a
    # translated city label ("纽约") ahead of a small village named "New York".
    return results[0]


def _number(value):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise ValueError()
    return value


@lru_cache(maxsize=16)
def _forecast(lat, lon, interval):
    # The time bucket expires previous results without storing files on disk.
    data = _request(FORECAST, latitude=lat, longitude=lon, timezone="auto", forecast_days=3,
                    current="temperature_2m,relative_humidity_2m,weather_code",
                    daily="weather_code,temperature_2m_max,temperature_2m_min")
    now, days = data["current"], data["daily"]
    daily = [
        dict(date=date.fromisoformat(days["time"][i]).isoformat(),
             min=_number(days["temperature_2m_min"][i]),
             max=_number(days["temperature_2m_max"][i]),
             condition=CONDITIONS[days["weather_code"][i]])
        for i in range(3)
    ]
    return dict(temperature=_number(now["temperature_2m"]),
                condition=CONDITIONS[now["weather_code"]],
                humidity=_number(now["relative_humidity_2m"]),
                time=datetime.fromisoformat(now["time"]).isoformat(timespec="minutes"),
                timezone=data["timezone"], daily=daily,
                source="Open-Meteo", url="https://open-meteo.com/")


def lookup(city: str) -> dict:
    """Local ISO times and Celsius; daily includes today in the city's zone."""
    name = city.strip().replace("，", ",") if isinstance(city, str) else ""
    if not (1 <= len(name) <= 60 and any(c.isalpha() for c in name)
            and re.fullmatch(r"[\w .,'’·-]+", name) and "_" not in name):
        return {"error": "请输入城市名，例如杭州、上海或 London。"}
    if len(name) == 1:
        return {"error": "城市名过短，请输入全名。"}
    if len(name) > 2:
        name = name.removesuffix("市")
    try:
        place = _locate(name)
        if not place:
            return {"error": "没有找到这座城市。请核对名称，或试试拼音。"}
        data = _forecast(place["latitude"], place["longitude"], int(monotonic() // 600))
        return dict(city=place["name"], region=place.get("admin1", ""),
                    country=place.get("country", ""), **data)
    except HTTPError as exc:
        if exc.code == 429:
            return {"error": "天气服务查询次数已达上限，请稍后再试。"}
        return {"error": "天气服务暂时不可用，请稍后再试。"}
    except (OSError, HTTPException) as exc:
        if isinstance(exc, TimeoutError) or isinstance(getattr(exc, "reason", None), TimeoutError):
            return {"error": "天气查询超时，请稍后重试。"}
        return {"error": "暂时连不上天气服务，请检查网络后重试。"}
    except (ValueError, TypeError, AttributeError, LookupError, OverflowError):
        return {"error": "天气服务返回的数据不完整，请稍后再试。"}
