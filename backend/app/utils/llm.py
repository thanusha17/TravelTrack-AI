import google.generativeai as genai
import json
import re
from typing import Dict, Any

from app.config import settings

# Configure the Gemini API client
genai.configure(api_key=settings.GEMINI_API_KEY)

def clean_json_response(text: str) -> str:
    """
    Strips markdown code fences (like ```json ... ```) from Gemini's response
    so that it can be loaded reliably with json.loads.
    """
    text = text.strip()
    # Remove code blocks
    text = re.sub(r"^```(?:json)?", "", text, flags=re.IGNORECASE)
    text = re.sub(r"```$", "", text, flags=re.IGNORECASE)
    return text.strip()

def parse_expense_text(text: str, today_date: str, home_currency: str = "INR") -> Dict[str, Any]:
    """
    Extracts structured travel expense details from a raw text string using Gemini 1.5 Flash.
    """
    if not settings.GEMINI_API_KEY:
        raise ValueError("GEMINI_API_KEY is not configured in the backend environment.")

    model = genai.GenerativeModel("gemini-flash-latest")
    
    prompt = f"""
    You are a structured parser for travel expenses. Parse the following expense description.
    Current date context (use this to calculate relative dates if needed): {today_date}
    Default/Home currency: {home_currency}

    Expense text: "{text}"

    You MUST return ONLY a raw JSON object with the following fields:
    - amount_local: float (the numeric amount spent)
    - currency_local: string (3-letter uppercase ISO currency code. If a symbol like $, €, £, or words like "rupees", "baht", "bucks" are used, map them correctly. If unknown or not specified, use the home currency: {home_currency})
    - category: string (MUST be one of: Food, Stay, Transport, Shopping, Activities, Misc. Choose the closest fit)
    - description: string (brief description of the item or action, e.g. "Taxi ride", "Lunch at cafe")

    Examples:
    1. "spent 800 rupees on dinner" ->
       {{"amount_local": 800.0, "currency_local": "INR", "category": "Food", "description": "Dinner"}}
    
    2. "1200 THB for taxi yesterday" ->
       {{"amount_local": 1200.0, "currency_local": "THB", "category": "Transport", "description": "Taxi"}}
       
    3. "hotel booking $120" ->
       {{"amount_local": 120.0, "currency_local": "USD", "category": "Stay", "description": "Hotel booking"}}

    Do not include any chat formatting, notes, warnings, or markdown code blocks. Return only the raw JSON.
    """
    
    # Set generation config to request JSON directly
    response = model.generate_content(
        prompt,
        generation_config={"response_mime_type": "application/json"}
    )
    
    cleaned = clean_json_response(response.text)
    return json.loads(cleaned)

def parse_expense_receipt(image_bytes: bytes, mime_type: str, today_date: str, home_currency: str = "INR") -> Dict[str, Any]:
    """
    Analyzes a receipt/bill image and extracts expense details using Gemini 1.5 Flash's multimodal vision capabilities.
    """
    if not settings.GEMINI_API_KEY:
        raise ValueError("GEMINI_API_KEY is not configured in the backend environment.")

    model = genai.GenerativeModel("gemini-flash-latest")
    
    prompt = f"""
    Analyze this receipt/bill image and extract the transaction details.
    Current date context (use this to calculate relative dates if needed): {today_date}
    Default/Home currency: {home_currency}

    You MUST return ONLY a raw JSON object containing:
    - amount_local: float (the final total amount paid)
    - currency_local: string (3-letter uppercase ISO currency code. Extract from currency symbols like $, €, £, or text. If not clear, default to {home_currency})
    - category: string (MUST be one of: Food, Stay, Transport, Shopping, Activities, Misc. Choose the closest fit based on merchant/receipt items)
    - description: string (short merchant name or main items purchased, e.g. "Starbucks", "Hotel Stay", "Supermarket")

    Ensure the output is a valid JSON object. Do not include any explanations or markdown formatting blocks.
    """
    
    image_part = {
        "mime_type": mime_type,
        "data": image_bytes
    }
    
    # Request JSON output structure
    response = model.generate_content(
        [image_part, prompt],
        generation_config={"response_mime_type": "application/json"}
    )
    
    cleaned = clean_json_response(response.text)
    return json.loads(cleaned)

def generate_budget_pacing(
    total_budget: float,
    days_remaining: int,
    spend_so_far: float,
    days_elapsed: int,
    today_date: str
) -> Dict[str, Any]:
    """
    Computes a budget pacing analysis using Gemini 1.5 Flash.
    Provides a robust programmatic fallback if the LLM call fails.
    """
    from datetime import datetime, timedelta

    amount_remaining = total_budget - spend_so_far
    today = datetime.strptime(today_date, "%Y-%m-%d")

    # Programmatic Fallback Calculations
    if spend_so_far <= 0:
        fallback_status = "under_budget"
        fallback_date = "Never"
        fallback_advisory = "No expenses recorded yet. You're ready to start your adventure!"
    else:
        daily_burn = spend_so_far / max(1, days_elapsed)
        if days_remaining <= 0:
            if amount_remaining < 0:
                fallback_status = "over_budget"
                fallback_date = today_date
                fallback_advisory = "The trip is over and you've exceeded your budget. Time to save up!"
            else:
                fallback_status = "under_budget"
                fallback_date = "Never"
                fallback_advisory = "Congratulations! You completed the trip within your budget."
        else:
            if amount_remaining < 0:
                fallback_status = "over_budget"
                fallback_date = today_date
                fallback_advisory = "Alert! You've already blown past your total budget. Stop splurging immediately!"
            else:
                days_until_exhaustion = amount_remaining / daily_burn
                exhausted_date = today + timedelta(days=days_until_exhaustion)
                fallback_date = exhausted_date.strftime("%Y-%m-%d")
                
                if days_until_exhaustion < days_remaining:
                    fallback_status = "over_budget"
                    fallback_advisory = f"Warning: At your current spend rate, you will run out of money on {fallback_date}. Tighten those purse strings!"
                elif days_until_exhaustion > days_remaining * 1.2:
                    fallback_status = "under_budget"
                    fallback_advisory = "Looking good! You're spending well under budget. Keep it up or treat yourself!"
                else:
                    fallback_status = "on_track"
                    fallback_advisory = "You're right on track with your budget. Keep keeping a close eye on your spending."

    fallback_res = {
        "status": fallback_status,
        "projected_exhaustion_date": fallback_date,
        "advisory_message": fallback_advisory
    }

    if not settings.GEMINI_API_KEY:
        return fallback_res

    prompt = f"""
    You are a "Splurge Advisor" budget pacing analyzer for a trip.
    Analyze the following budget pacing metrics for a trip:
    - Total Budget: {total_budget}
    - Days Remaining: {days_remaining}
    - Spend So Far: {spend_so_far}
    - Days Elapsed: {days_elapsed}
    - Today's Date (YYYY-MM-DD): {today_date}

    Your task is to evaluate the budget status and determine:
    1. A status: choose exactly one of: "under_budget", "over_budget", "on_track".
       - "over_budget" means the current spend rate will exceed or has already exceeded the total budget before the trip ends.
       - "under_budget" means the current spend rate is safely below the budget.
       - "on_track" means the spend rate is close to matching the budgeted pace.
    2. A projected exhaustion date (formatted as "YYYY-MM-DD" or "Never" if budget is not on track to be exhausted, or "N/A" if there are no expenses yet).
       To estimate this: calculate the average daily spend so far (Spend So Far / Days Elapsed). If Days Elapsed is 0, assume today. Then project when the remaining budget will run out based on this rate.
    3. A short, witty, and engaging advisory message (the "Splurge Advisor") that advises the travelers on their spending habits (e.g., warning them to slow down, giving them the green light to splurge, or telling them to keep up the good work). Keep it under 2 sentences.

    You MUST return ONLY a valid JSON object matching this schema:
    {{
      "status": "under_budget" | "over_budget" | "on_track",
      "projected_exhaustion_date": "YYYY-MM-DD" or "Never" or "N/A",
      "advisory_message": "string"
    }}

    Do not include any chat formatting, markdown code blocks, or explanations outside the JSON structure.
    """

    try:
        model = genai.GenerativeModel("gemini-flash-latest")
        response = model.generate_content(
            prompt,
            generation_config={"response_mime_type": "application/json"}
        )
        cleaned = clean_json_response(response.text)
        result = json.loads(cleaned)

        if "status" in result and "projected_exhaustion_date" in result and "advisory_message" in result:
            if result["status"] in ["under_budget", "over_budget", "on_track"]:
                return result
        return fallback_res
    except Exception as e:
        print(f"Error in LLM pacing generation: {e}. Falling back to programmatic calculation.")
        return fallback_res


def detect_scam_or_overpricing(
    amount_local: float,
    currency_local: str,
    category: str,
    description: str,
    city: str
) -> Dict[str, Any]:
    """
    Evaluates if an expense is a likely scam, typo, or extreme overpricing
    relying entirely on Gemini's real-time contextual knowledge.
    Returns: {"is_scam_flag": bool, "scam_reason": Optional[str]}
    """
    fallback_res = {
        "is_scam_flag": False,
        "scam_reason": None
    }

    if not settings.GEMINI_API_KEY:
        return fallback_res

    prompt = f"""
    You are a "Travel Scam and Overpricing Detector" assistant.
    Analyze the following travel expense logged in {city}:
    - Expense Description: "{description}"
    - Category: {category}
    - Amount Paid: {amount_local} {currency_local}

    Your tasks:
    1. Determine if this transaction represents a likely scam, severe overpricing, or an input typo (like adding an extra zero, e.g. paying 10,000 JPY instead of 1,000 JPY for a meal or 50,000 JPY instead of 5,000 JPY for a taxi).
    2. If the price is reasonable or typical for the description (e.g. fine dining, boutique shopping, long distance taxi/airport transfer), do NOT flag it as a scam (is_scam_flag = false). Only flag clear scams, massive overpricing outliers, or obvious typo entries.
    3. Rely on your internal knowledge of typical rates, prices, routes, and currencies in {city} for category {category} and description "{description}" to make your decision.

    You MUST return ONLY a valid JSON object matching this schema:
    {{
      "is_scam_flag": true or false,
      "scam_reason": "Provide a brief reason, e.g., 'Overpriced taxi ride. A typical taxi for this route in Bangkok is under 300 THB, but you paid 2000 THB.' or 'Safe. Standard market rate for a meal in Tokyo is around 1000-1500 JPY.' Keep it under 2 sentences."
    }}

    Do not include any chat formatting, markdown code blocks, or explanations outside the JSON structure.
    """

    try:
        model = genai.GenerativeModel("gemini-flash-latest")
        response = model.generate_content(
            prompt,
            generation_config={"response_mime_type": "application/json"}
        )
        cleaned = clean_json_response(response.text)
        result = json.loads(cleaned)
        
        # Verify the structure is valid
        if "is_scam_flag" in result and "scam_reason" in result:
            if isinstance(result["is_scam_flag"], bool):
                return result
        return fallback_res
    except Exception as e:
        print(f"Error in LLM scam evaluation: {e}")
        return fallback_res


def generate_scam_chat_response(
    message: str,
    history: list,
    destinations: list,
    home_currency: str
) -> str:
    """
    Generates a chatbot reply to help users verify prices/deals in real-time.
    """
    fallback_reply = (
        "I am currently operating in offline mode. Please verify typical prices locally or "
        "double check with local guidelines. Standard taxi rides or small meals are usually "
        "within 10-20 USD equivalent, but private tours or long airport transfers can be higher."
    )

    if not settings.GEMINI_API_KEY:
        return fallback_reply

    dest_str = ", ".join(destinations) if destinations else "your destination"

    system_instruction = f"""
    You are the "AI Scam Consultant" chatbot for TravelTrack Pro.
    You help travelers verify if they are being scammed, overcharged, or if a price is fair BEFORE they make a purchase.

    Current Trip Context:
    - Destination cities: {dest_str}
    - User's home currency: {home_currency}

    Behavior guidelines:
    - Be conversational, helpful, professional, and clear.
    - Evaluate user queries about prices (e.g. taxi rides, tours, street foods, entry tickets, services) in these destination cities.
    - Advise if a quoted price is a standard rate, slightly high, or a blatant scam/overcharge.
    - If a price is highly inflated (e.g. taxi driver asking 5x standard rate, tour vendor tourist trap), warn the user immediately and explain what standard rates should look like.
    - Recommend negotiation tips or alternatives where appropriate (e.g. using official ride-hailing apps like Grab in Bangkok, purchasing train passes, avoiding unlicensed guides).
    - Convert foreign currencies to the traveler's home currency ({home_currency}) when helpful for comparison.
    - Keep responses concise (under 4 sentences) and highly actionable.
    """

    try:
        model = genai.GenerativeModel(
            model_name="gemini-flash-latest",
            system_instruction=system_instruction
        )
        
        # Prepare contents list
        contents = []
        for h in history:
            contents.append({
                "role": "user" if h.role == "user" else "model",
                "parts": [h.content]
            })
            
        contents.append({
            "role": "user",
            "parts": [message]
        })
        
        response = model.generate_content(contents)
        return response.text.strip()
    except Exception as e:
        print(f"Error in AI Scam Chat response: {e}")
        return fallback_reply



