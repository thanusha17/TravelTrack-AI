from fastapi import APIRouter, Depends, HTTPException, status, Query, File, UploadFile
from typing import List, Optional
from beanie import PydanticObjectId
from datetime import datetime

from app.models import Journey, Expense, ExpenseSplit, User
from app.schemas import SuccessResponse, ExpenseCreate, ExpenseOut, ExpenseParseTextRequest, ExpenseParseResponse, ExpenseUpdate
from app.utils.auth_deps import get_current_user
from app.utils.llm import parse_expense_text, parse_expense_receipt, detect_scam_or_overpricing
from app.utils.exchange import get_exchange_rate


router = APIRouter(prefix="/api/expenses", tags=["Expenses"])



@router.post("", response_model=SuccessResponse[ExpenseOut], status_code=status.HTTP_201_CREATED)
async def create_expense(
    expense_data: ExpenseCreate,
    current_user: User = Depends(get_current_user)
):
    """
    Logs a new manual expense against a journey.
    Calculates the home-currency amount and defaults splits equally among journey members.
    """
    # Fetch journey and verify access
    journey = await Journey.get(expense_data.journey_id)
    if not journey:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "JOURNEY_NOT_FOUND",
                "message": f"Journey with ID {expense_data.journey_id} does not exist."
            }
        )
        
    if journey.owner_id != current_user.id and current_user.id not in journey.member_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "You do not have permission to log expenses to this journey."
            }
        )
        
    # Calculate exchange rate and amount_home
    rate = get_exchange_rate(expense_data.currency_local, current_user.home_currency)
    amount_home = round(expense_data.amount_local * rate, 2)
    
    # Auto-generate splits equally among journey members or use custom splits
    if expense_data.splits:
        total_split = sum(s.share_amount for s in expense_data.splits)
        if abs(total_split - expense_data.amount_local) > 0.05:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail={
                    "code": "INVALID_SPLITS",
                    "message": f"Sum of splits ({total_split:.2f}) must equal the total expense amount ({expense_data.amount_local:.2f})."
                }
            )
        splits = [
            ExpenseSplit(user_id=s.user_id, share_amount=s.share_amount, has_settled=False)
            for s in expense_data.splits
        ]
    else:
        member_ids = journey.member_ids if journey.member_ids else [current_user.id]
        num_members = len(member_ids)
        share = round(expense_data.amount_local / num_members, 2)
        
        splits = [
            ExpenseSplit(user_id=mid, share_amount=share, has_settled=False)
            for mid in member_ids
        ]
    
    # Infer destination city for scam/overpricing check
    is_scam = False
    scam_reason = None
    if journey.destinations:
        desc_lower = expense_data.description.lower()
        city = journey.destinations[0]
        for dest in journey.destinations:
            if dest.lower() in desc_lower:
                city = dest
                break
        
        try:
            detection_res = detect_scam_or_overpricing(
                amount_local=expense_data.amount_local,
                currency_local=expense_data.currency_local.upper(),
                category=expense_data.category,
                description=expense_data.description,
                city=city
            )
            is_scam = detection_res.get("is_scam_flag", False)
            scam_reason = detection_res.get("scam_reason", None)
        except Exception as e:
            print(f"Error in scam check execution: {e}")

    # Initialize the expense model
    expense = Expense(
        journey_id=expense_data.journey_id,
        paid_by=current_user.id,
        amount_local=expense_data.amount_local,
        currency_local=expense_data.currency_local.upper(),
        amount_home=amount_home,
        exchange_rate_used=rate,
        category=expense_data.category,
        description=expense_data.description,
        splits=splits,
        is_scam_flag=is_scam,
        scam_reason=scam_reason,
        created_at=expense_data.created_at if expense_data.created_at else None
    )
    await expense.insert()
    
    return SuccessResponse(data=expense)

@router.get("", response_model=SuccessResponse[List[ExpenseOut]])
async def list_expenses(
    journey_id: str = Query(..., description="The ID of the journey to fetch expenses for"),
    current_user: User = Depends(get_current_user)
):
    """
    List all expenses logged against a specific journey.
    """
    try:
        oid = PydanticObjectId(journey_id)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_ID",
                "message": f"'{journey_id}' is not a valid journey ID format."
            }
        )
        
    # Check if the journey exists and if user is authorized to see it
    journey = await Journey.get(oid)
    if not journey:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "JOURNEY_NOT_FOUND",
                "message": f"Journey with ID {journey_id} does not exist."
            }
        )
        
    if journey.owner_id != current_user.id and current_user.id not in journey.member_ids:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "You do not have permission to view expenses for this journey."
            }
        )
        
    # Query all expenses for this journey ID, sorted by created_at descending
    expenses = await Expense.find(Expense.journey_id == oid).sort(-Expense.created_at).to_list()
    
    return SuccessResponse(data=expenses)

@router.post("/parse-text", response_model=SuccessResponse[ExpenseParseResponse])
async def parse_text_expense(
    payload: ExpenseParseTextRequest,
    current_user: User = Depends(get_current_user)
):
    """
    Parses natural language text to extract expense amount, currency, category, and description.
    """
    today_date = datetime.utcnow().strftime("%Y-%m-%d")
    try:
        parsed_data = parse_expense_text(
            text=payload.text,
            today_date=today_date,
            home_currency=current_user.home_currency
        )
        return SuccessResponse(data=parsed_data)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "LLM_PARSING_FAILED",
                "message": f"Couldn't understand that. Please try rephrasing. Error: {str(e)}"
            }
        )

@router.post("/parse-receipt", response_model=SuccessResponse[ExpenseParseResponse])
async def parse_receipt_expense(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user)
):
    """
    Uploads a receipt image and uses Gemini multimodal parsing to extract expense fields.
    """
    if not file.content_type.startswith("image/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_FILE_TYPE",
                "message": "Only image files (JPEG, PNG, etc.) are allowed for receipt parsing."
            }
        )
        
    today_date = datetime.utcnow().strftime("%Y-%m-%d")
    try:
        image_bytes = await file.read()
        parsed_data = parse_expense_receipt(
            image_bytes=image_bytes,
            mime_type=file.content_type,
            today_date=today_date,
            home_currency=current_user.home_currency
        )
        return SuccessResponse(data=parsed_data)
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={
                "code": "RECEIPT_PARSING_FAILED",
                "message": f"Could not parse receipt. Ensure image is clear and try again. Error: {str(e)}"
            }
        )

@router.delete("/{id}", response_model=SuccessResponse[bool])
async def delete_expense(
    id: str,
    current_user: User = Depends(get_current_user)
):
    """
    Deletes an existing expense if authorized.
    """
    try:
        oid = PydanticObjectId(id)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_ID",
                "message": f"'{id}' is not a valid expense ID format."
            }
        )
        
    expense = await Expense.get(oid)
    if not expense:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "EXPENSE_NOT_FOUND",
                "message": f"Expense with ID {id} does not exist."
            }
        )
        
    # Check authorization (payer of expense or owner of journey)
    journey = await Journey.get(expense.journey_id)
    if not journey:
        # Orphan expense, allow deletion
        await expense.delete()
        return SuccessResponse(data=True)
        
    if expense.paid_by != current_user.id and journey.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "You do not have permission to delete this expense."
            }
        )
        
    await expense.delete()
    return SuccessResponse(data=True)

@router.put("/{id}", response_model=SuccessResponse[ExpenseOut])
async def update_expense(
    id: str,
    expense_data: ExpenseUpdate,
    current_user: User = Depends(get_current_user)
):
    """
    Updates an existing expense, recalculates home currency, and updates splits.
    """
    try:
        oid = PydanticObjectId(id)
    except Exception:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "INVALID_ID",
                "message": f"'{id}' is not a valid expense ID format."
            }
        )
        
    expense = await Expense.get(oid)
    if not expense:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "EXPENSE_NOT_FOUND",
                "message": f"Expense with ID {id} does not exist."
            }
        )
        
    journey = await Journey.get(expense.journey_id)
    if not journey:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "JOURNEY_NOT_FOUND",
                "message": "The associated journey for this expense does not exist."
            }
        )
        
    # Authorization checks
    if expense.paid_by != current_user.id and journey.owner_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "code": "FORBIDDEN",
                "message": "You do not have permission to update this expense."
            }
        )
        
    # Update fields if provided
    recalc_home = False
    if expense_data.amount_local is not None:
        expense.amount_local = expense_data.amount_local
        recalc_home = True
        
    if expense_data.currency_local is not None:
        expense.currency_local = expense_data.currency_local.upper()
        recalc_home = True
        
    if expense_data.category is not None:
        expense.category = expense_data.category
        
    if expense_data.description is not None:
        expense.description = expense_data.description
        
    if expense_data.created_at is not None:
        expense.created_at = expense_data.created_at
        
    # Recalculate exchange rate and amount_home if local amount or currency changed
    if recalc_home:
        rate = get_exchange_rate(expense.currency_local, current_user.home_currency)
        expense.amount_home = round(expense.amount_local * rate, 2)
        expense.exchange_rate_used = rate
        
        # Recalculate splits
        member_ids = journey.member_ids if journey.member_ids else [current_user.id]
        num_members = len(member_ids)
        share = round(expense.amount_local / num_members, 2)
        
        # Retain has_settled flags if they exist, or regenerate
        for split in expense.splits:
            split.share_amount = share
            
    # Re-run scam check if amount, currency, category, or description changed
    recheck_scam = (
        expense_data.amount_local is not None or
        expense_data.currency_local is not None or
        expense_data.category is not None or
        expense_data.description is not None
    )

    if recheck_scam and journey.destinations:
        desc_lower = expense.description.lower()
        city = journey.destinations[0]
        for dest in journey.destinations:
            if dest.lower() in desc_lower:
                city = dest
                break
        
        try:
            detection_res = detect_scam_or_overpricing(
                amount_local=expense.amount_local,
                currency_local=expense.currency_local.upper(),
                category=expense.category,
                description=expense.description,
                city=city
            )
            expense.is_scam_flag = detection_res.get("is_scam_flag", False)
            expense.scam_reason = detection_res.get("scam_reason", None)
        except Exception as e:
            print(f"Error in scam check execution during update: {e}")

    await expense.save()
    return SuccessResponse(data=expense)

