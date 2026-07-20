import json
import urllib.request
import logging
from app.config import settings

logger = logging.getLogger("uvicorn.error")

def get_fallback_rate(local: str, home: str) -> float:
    """
    Fallback static rates to ensure system robustness if API is down or key is missing.
    """
    local = local.upper()
    home = home.upper()
    if local == home:
        return 1.0
        
    if home == "INR":
        rates = {
            "USD": 83.5,
            "EUR": 90.8,
            "THB": 2.45,
            "SGD": 62.0,
            "JPY": 0.54,
            "GBP": 107.5,
            "CAD": 61.2,
            "AUD": 55.4
        }
        return rates.get(local, 1.0)
    elif home == "USD":
        rates = {
            "INR": 0.012,
            "EUR": 1.08,
            "THB": 0.029,
            "SGD": 0.74,
            "JPY": 0.0064,
            "GBP": 1.28
        }
        return rates.get(local, 1.0)
    return 1.0

def get_exchange_rate(local: str, home: str) -> float:
    """
    Fetches the live exchange rate from ExchangeRate-API to convert local currency to home currency.
    If EXCHANGE_RATE_API_KEY is not configured or request fails, falls back to static dictionary rates.
    """
    local = local.upper()
    home = home.upper()
    
    if local == home:
        return 1.0

    api_key = settings.EXCHANGE_RATE_API_KEY
    if not api_key:
        logger.warning("EXCHANGE_RATE_API_KEY is not configured. Using local fallback rates.")
        return get_fallback_rate(local, home)

    url = f"https://v6.exchangerate-api.com/v6/{api_key}/pair/{local}/{home}"
    try:
        req = urllib.request.Request(url, headers={'User-Agent': 'TravelTrack/1.0'})
        with urllib.request.urlopen(req, timeout=5.0) as response:
            if response.status == 200:
                data = json.loads(response.read().decode('utf-8'))
                if data.get("result") == "success":
                    rate = float(data["conversion_rate"])
                    logger.info(f"Fetched live rate: 1 {local} = {rate} {home}")
                    return rate
                else:
                    logger.error(f"ExchangeRate-API error: {data.get('error-type')}")
            else:
                logger.error(f"ExchangeRate-API returned status code: {response.status}")
    except Exception as e:
        logger.error(f"Error fetching live exchange rate: {str(e)}. Falling back to local rates.")
        
    return get_fallback_rate(local, home)
