# %% [markdown]
# ## 2. 사내 API Tool (목업)
# 고객정보·신용평가·여신 시스템과 매뉴얼 검색을 부르는 Tool입니다. 아직 실제 API가 없으므로 `LLMToolEmulator`(1주차 05)가 Tool 설명을 보고 결과를 대신 만듭니다.
# 실제 시스템과 연결할 곳은 `[API 교체 지점]` 주석으로 표시했습니다.

# %%
# 사내 API Tool 정의 — 이름·설명(docstring)·인자 타입이 Tool의 3요소입니다
from langchain_core.tools import tool


@tool
def get_customer_profile(customer_id: str) -> str:
    """고객번호로 고객정보 시스템(CIF)에서 고객 기본 정보를 조회합니다.
    반환 형식: 이름, 연소득(원), 기존 대출 잔액(원), 거래 기간(년)을 담은 JSON 문자열"""
    # [API 교체 지점] 고객정보 시스템(CIF) 조회 API
    # 실제 연동 시: CIF 조회 API 응답 JSON을 문자열로 반환하고 EMULATED_TOOLS에서 이 이름을 뺍니다.
    return "실제 API 연동 전입니다. LLMToolEmulator가 결과를 대신 만듭니다."


@tool
def get_credit_score(customer_id: str) -> str:
    """고객번호로 신용평가 시스템(CB)에서 신용점수와 등급을 조회합니다.
    반환 형식: 신용점수(1~1000), 신용등급(1~10), 조회 일자를 담은 JSON 문자열"""
    # [API 교체 지점] 신용평가 시스템(CB) 조회 API
    # 실제 연동 시: CB 조회 API 응답 JSON을 문자열로 반환하고 EMULATED_TOOLS에서 이 이름을 뺍니다.
    return "실제 API 연동 전입니다. LLMToolEmulator가 결과를 대신 만듭니다."


@tool
def get_loan_limit(customer_id: str, annual_income: int, credit_score: int) -> str:
    """고객번호, 연소득(원), 신용점수로 여신 시스템에서 신용대출 가능 한도를 산출합니다.
    반환 형식: 대출 가능 한도(원), 적용 DSR(%), 예상 금리 구간(%)을 담은 JSON 문자열"""
    # [API 교체 지점] 여신 한도 산출 API
    # 실제 연동 시: 한도 산출 API에 세 값을 넘기고 응답 JSON을 문자열로 반환한 뒤 EMULATED_TOOLS에서 이 이름을 뺍니다.
    return "실제 API 연동 전입니다. LLMToolEmulator가 결과를 대신 만듭니다."


@tool
def search_loan_manual(query: str) -> str:
    """질문 키워드로 사내 여신 상품 매뉴얼을 검색합니다.
    반환 형식: 관련 상품명, 핵심 안내 문장 2~3개, 매뉴얼 조항 번호를 담은 텍스트"""
    # [API 교체 지점] 여신 상품 매뉴얼 검색 API
    # 실제 연동 시: 매뉴얼 검색 API 결과를 문자열로 반환하고 EMULATED_TOOLS에서 이 이름을 뺍니다.
    return "실제 API 연동 전입니다. LLMToolEmulator가 결과를 대신 만듭니다."


# Emulator가 가로챌 Tool 목록 — 실제 API로 바꾼 Tool은 여기서 뺍니다
EMULATED_TOOLS = ["get_customer_profile", "get_credit_score", "get_loan_limit", "search_loan_manual"]
print("목업 Tool:", EMULATED_TOOLS)

# %% [markdown]
# ## 3. State 정의
# 모든 노드가 함께 보고 적는 작업지시서입니다. 입력 칸과 노드가 채우는 칸을 주석으로 구분했습니다.

# %%
# State 정의 — 공유할 데이터의 "칸"
import operator
from typing import Annotated
from typing_extensions import TypedDict
from langgraph.graph.message import add_messages


class LoanConsultState(TypedDict):
    messages: Annotated[list, add_messages]   # 입력: 고객 문의 (대화 기록이 쌓임)
    customer_id: str        # 입력: 고객번호 (예: "C-1024")
    request_amount: int     # 입력: 희망 대출금액 (단위: 원)
    category: str           # classify 노드가 채움 — "limit" / "general" / "out_of_scope"
    credit_score: int       # lookup 노드가 채움 — 신용점수 (1~1000)
    loan_limit: int         # lookup 노드가 채움 — 대출 가능 한도 (단위: 원)
    approval: str           # review 노드가 채움 — "자동 승인" / "심사역 승인" / "심사역 반려"
    answer: str             # notify·reject·consult·out_of_scope 노드가 채우는 최종 안내문
    logs: Annotated[list, operator.add]   # 각 노드가 처리 단계를 append

# %% [markdown]
# ## 4. 노드 정의
# ### 4-1. classify — 문의 분류
# LLM이 문의를 읽고 세 갈래 중 하나를 고릅니다. `with_structured_output`과 `Literal`로 정해진 값만 받습니다 (2주차 02 LLM 라우터).

# %%
# [분류 노드] LLM 라우터 — 정해진 카테고리만 반환
from typing import Literal
from pydantic import BaseModel, Field


class RouteDecision(BaseModel):
    category: Literal["limit", "general", "out_of_scope"] = Field(description="""문의 유형:
    - limit: 내 대출 한도·가능 금액을 알고 싶은 문의
    - general: 대출 상품·금리·서류 같은 일반 상담
    - out_of_scope: 대출과 관계없는 문의""")
    reason: str   # 분류 근거


router_llm = model.with_structured_output(RouteDecision)


def classify(state: LoanConsultState):
    question = state["messages"][-1].content
    decision = router_llm.invoke(question)
    print(f"  [분류] {decision.category} — {decision.reason[:40]}")
    return {"category": decision.category, "logs": [f"분류: {decision.category}"]}

# %% [markdown]
# ### 4-2. lookup — 한도 조회
# 조회 담당 Agent가 사내 API Tool 3개를 불러 고객 정보·신용점수·한도를 모읍니다 (1주차 03 `create_agent`, 1주차 05 `LLMToolEmulator`).
# `response_format`으로 필요한 값만 받아 State에 옮깁니다 (1주차 06).

# %%
# [조회 Agent] 사내 API Tool + LLMToolEmulator + Structured Output
from langchain.agents import create_agent
from langchain.agents.middleware import LLMToolEmulator
from langchain_core.messages import HumanMessage, AIMessage


class LimitInfo(BaseModel):
    credit_score: int = Field(description="신용점수 (1~1000)")
    loan_limit: int = Field(description="대출 가능 한도 (단위: 원)")
    summary: str = Field(description="조회 결과 한 줄 요약")


lookup_agent = create_agent(
    model=model,
    tools=[get_customer_profile, get_credit_score, get_loan_limit],
    middleware=[LLMToolEmulator(tools=EMULATED_TOOLS, model=MODEL_NAME)],
    response_format=LimitInfo,
    system_prompt=(
        "당신은 KB 은행 여신 조회 담당입니다. "
        "고객 정보 → 신용점수 → 대출 한도 순서로 Tool을 불러 조회하고, 조회한 숫자만 그대로 정리하세요."
    ),
)


def lookup(state: LoanConsultState):
    result = lookup_agent.invoke({"messages": [HumanMessage(
        content=f"고객번호 {state['customer_id']}의 신용대출 한도를 조회해 주세요.")]})
    info = result["structured_response"]
    print(f"  [한도 조회] 신용점수 {info.credit_score}점 / 한도 {info.loan_limit:,}원")
    return {"credit_score": info.credit_score, "loan_limit": info.loan_limit,
            "logs": [f"한도 조회: {info.summary}"]}

# %% [markdown]
# ### 4-3. review — 심사역 확인
# 희망 금액이 1억 원 이상이거나 한도를 넘으면 그래프를 멈추고 심사역의 결정을 받습니다 (2주차 08 동적 Interrupt).
# 결정에 따라 `Command(goto=...)`로 다음 노드를 직접 고릅니다.

# %%
# [심사 노드] 조건에 따라 멈추고, 답에 따라 갈라지기
from langgraph.types import interrupt, Command

APPROVAL_THRESHOLD = 100_000_000   # 심사역 확인 기준 금액 (1억 원)


def review(state: LoanConsultState) -> Command[Literal["notify", "reject"]]:
    amount = state["request_amount"]
    if amount < APPROVAL_THRESHOLD and amount <= state["loan_limit"]:
        print(f"  [심사] {amount:,}원 — 자동 승인")
        return Command(goto="notify", update={"approval": "자동 승인", "logs": ["자동 승인"]})

    print(f"  [심사] {amount:,}원 — 심사역 확인 요청")
    decision = interrupt({
        "message": f"희망 금액 {amount:,}원 (한도 {state['loan_limit']:,}원, 신용점수 {state['credit_score']}점). 승인하시겠습니까?",
        "options": ["yes", "no"],
        "customer_id": state["customer_id"],
    })
    if decision == "yes":
        return Command(goto="notify", update={"approval": "심사역 승인", "logs": ["심사역 승인"]})
    return Command(goto="reject", update={"approval": "심사역 반려", "logs": ["심사역 반려"]})

# %% [markdown]
# ### 4-4. notify — 결과 안내
# 조회·심사 결과를 바탕으로 LLM이 고객 안내문을 씁니다 (2주차 04 Prompt Chaining의 마지막 단계).

# %%
# [안내 노드] 앞 단계 결과를 프롬프트에 넣어 안내문 작성
def notify(state: LoanConsultState):
    prompt = f"""다음 심사 결과로 고객 안내문을 3문장으로 작성하세요.
금리나 한도를 확정적으로 약속하는 표현은 쓰지 말고, 최종 조건은 서류 심사 후 확정된다고 안내하세요.
고객번호: {state['customer_id']}
희망 금액: {state['request_amount']:,}원
대출 가능 한도: {state['loan_limit']:,}원
신용점수: {state['credit_score']}점
심사 결과: {state['approval']}"""
    result = model.invoke([HumanMessage(content=prompt)])
    print("  [안내] 안내문 작성 완료")
    return {"answer": result.content, "messages": [AIMessage(content=result.content)],
            "logs": ["안내문 작성"]}

# %% [markdown]
# ### 4-5. reject — 반려 안내
# 심사역이 반려하면 정해진 문구로 안내합니다. LLM을 쓰지 않는 rule 노드입니다.

# %%
# [반려 노드] 정해진 문구
def reject(state: LoanConsultState):
    answer = (f"고객님, 희망하신 {state['request_amount']:,}원 대출은 심사 결과 지금 진행이 어렵습니다. "
              "가까운 영업점에서 금액과 조건을 다시 상담해 드리겠습니다.")
    print("  [반려] 반려 안내")
    return {"answer": answer, "messages": [AIMessage(content=answer)], "logs": ["반려 안내"]}

# %% [markdown]
# ### 4-6. consult — 일반 상담
# 상품·금리·서류 같은 일반 문의는 매뉴얼 검색 Tool을 쓰는 상담 Agent가 답합니다 (2주차 03 V2 Agent 라우팅).

# %%
# [상담 Agent] 매뉴얼 검색 Tool + LLMToolEmulator
consult_agent = create_agent(
    model=model,
    tools=[search_loan_manual],
    middleware=[LLMToolEmulator(tools=EMULATED_TOOLS, model=MODEL_NAME)],
    system_prompt=(
        "당신은 KB 은행 여신 상담사입니다. 반드시 search_loan_manual로 매뉴얼을 찾아 근거를 들어 답하세요. "
        "금리·한도를 확정적으로 약속하지 마세요."
    ),
)


def consult(state: LoanConsultState):
    result = consult_agent.invoke({"messages": state["messages"]})
    answer = result["messages"][-1].content
    print("  [상담] 매뉴얼 기반 답변 완료")
    return {"answer": answer, "messages": [AIMessage(content=answer)], "logs": ["일반 상담"]}

# %% [markdown]
# ### 4-7. out_of_scope — 범위 밖 안내
# 대출과 관계없는 문의는 고객센터로 안내하고 끝냅니다.

# %%
# [범위 밖 노드] 정해진 문구
def out_of_scope(state: LoanConsultState):
    answer = "대출 관련 문의만 도와드릴 수 있습니다. 다른 업무는 고객센터(1588-9999)로 문의해 주세요."
    print("  [범위 밖] 고객센터 안내")
    return {"answer": answer, "messages": [AIMessage(content=answer)], "logs": ["범위 밖 안내"]}

# %% [markdown]
# ## 5. 라우팅 함수
# classify가 채운 `category`를 그대로 다음 경로 이름으로 돌려줍니다. 라우팅 함수는 LLM을 부르지 않고 State만 읽습니다.

# %%
# 라우팅 함수 — category 값 → 경로 이름
def route_by_category(state: LoanConsultState) -> str:
    return state["category"]

# %% [markdown]
# ## 6. 그래프 조립
# review → notify / reject 연결은 `Command(goto)`가 정하므로 엣지를 그리지 않습니다. interrupt를 쓰므로 checkpointer를 붙입니다.

# %%
# 그래프 조립 — 노드 등록 → 엣지 연결 → compile
from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.memory import InMemorySaver

builder = StateGraph(LoanConsultState)
builder.add_node("classify", classify)
builder.add_node("lookup", lookup)
builder.add_node("review", review)
builder.add_node("notify", notify)
builder.add_node("reject", reject)
builder.add_node("consult", consult)
builder.add_node("out_of_scope", out_of_scope)

builder.add_edge(START, "classify")
builder.add_conditional_edges(
    "classify",
    route_by_category,
    {"limit": "lookup", "general": "consult", "out_of_scope": "out_of_scope"},
)
builder.add_edge("lookup", "review")
# review → notify / reject 는 Command(goto)가 정합니다
builder.add_edge("notify", END)
builder.add_edge("reject", END)
builder.add_edge("consult", END)
builder.add_edge("out_of_scope", END)

app = builder.compile(checkpointer=InMemorySaver())
app

# %% [markdown]
# ## 7. 실행해 보기
# 희망 금액이 1억 원을 넘는 예시라 review에서 멈춥니다. 심사역 화면에 뜰 내용을 확인하고 `Command(resume="yes")`로 이어서 실행합니다.

# %%
SAMPLE_INPUT = {
    "messages": [{"role": "user", "content": "제 신용으로 대출이 얼마까지 나오는지 궁금해요. 1억 2천만 원 정도 필요합니다."}],
    "customer_id": "C-1024",
    "request_amount": 120_000_000,
    "category": "", "credit_score": 0, "loan_limit": 0,
    "approval": "", "answer": "", "logs": [],
}

if __name__ == "__main__":
    config = {"configurable": {"thread_id": "loan-001"}}
    result = app.invoke(SAMPLE_INPUT, config)

    if "__interrupt__" in result:
        print("[심사역 화면]", result["__interrupt__"][0].value["message"])
        result = app.invoke(Command(resume="yes"), config)

    print("분류:", result["category"])
    print("심사:", result["approval"])
    print("안내문:", result["answer"])
    for log in result["logs"]:
        print(" -", log)
