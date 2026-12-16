"""수업 범위 — 설계와 코드가 1~2주차에 다룬 개념만 쓰도록 하는 기준.

여기 있는 목록이 세 곳에서 쓰입니다.
- 설계 대화 프롬프트: AI가 제안할 수 있는 개념 목록
- 코드 작성 프롬프트: 수업 노트북과 같은 문법 예시
- 코드 검사: 허용 import 목록
"""

CONCEPTS = [
    # ── 1주차: LangChain ─────────────────────────────────────────────
    {
        "id": "W1-01", "week": 1, "notebook": "01_environment_and_basics",
        "title": "모델 호출과 메시지",
        "summary": "init_chat_model로 모델을 만들고 invoke/stream/batch로 호출한다. SystemMessage·HumanMessage·AIMessage로 대화를 구성한다.",
        "use_when": "LLM에게 글을 쓰게 하거나 요약·변환을 시킬 때",
    },
    {
        "id": "W1-02", "week": 1, "notebook": "02_prompt_and_chain",
        "title": "Prompt Template과 LCEL 체인",
        "summary": "ChatPromptTemplate, StrOutputParser, prompt | model | parser 체인, RunnablePassthrough·RunnableLambda.",
        "use_when": "같은 형식의 프롬프트를 값만 바꿔 반복 호출할 때",
    },
    {
        "id": "W1-03", "week": 1, "notebook": "03_tool_and_agent",
        "title": "Tool과 create_agent",
        "summary": "@tool(이름·설명·인자 스키마)로 Tool을 만들고 create_agent(model, tools, system_prompt)로 Agent를 만든다. Agent는 필요한 Tool을 스스로 고른다.",
        "use_when": "LLM이 상황을 보고 어떤 사내 시스템을 조회할지 직접 골라야 할 때",
    },
    {
        "id": "W1-04", "week": 1, "notebook": "04_structured_output",
        "title": "Structured Output",
        "summary": "Pydantic BaseModel·Field·Literal로 출력 형식을 정하고 model.with_structured_output으로 그 형식만 받는다.",
        "use_when": "분류 결과, 점수, 추출 항목처럼 코드가 바로 읽을 값이 필요할 때",
    },
    {
        "id": "W1-05", "week": 1, "notebook": "05_middleware_and_guardrails",
        "title": "Middleware와 Guardrails",
        "summary": "LLMToolEmulator(Tool 결과를 LLM이 대신 생성), PIIMiddleware(개인정보 마스킹), SummarizationMiddleware, before_agent(can_jump_to=['end']) 입력 가드, after_agent 출력 검증.",
        "use_when": "사내 API 없이 목업으로 돌릴 때, 개인정보를 가리거나 범위 밖 요청을 막을 때",
    },
    {
        "id": "W1-06", "week": 1, "notebook": "06_memory_and_advanced",
        "title": "Structured Output Agent와 Store",
        "summary": "create_agent(response_format=스키마)로 Agent의 최종 결과를 구조화해 받는다(result['structured_response']). InMemoryStore put/get/search/delete.",
        "use_when": "Agent가 Tool로 모은 정보를 정해진 칸으로 받아 다음 단계에 넘길 때",
    },
    # ── 2주차: LangGraph ─────────────────────────────────────────────
    {
        "id": "W2-01", "week": 2, "notebook": "01_state_node_graph_basics",
        "title": "State · Node · Edge 기초",
        "summary": "TypedDict State, 노드는 바꿀 칸만 반환, add_edge, START/END, compile/invoke, Reducer(operator.add, add_messages), rule 기반 조건부 엣지.",
        "use_when": "모든 그래프의 기본 골격",
    },
    {
        "id": "W2-02", "week": 2, "notebook": "02_agent_planning_state_routing",
        "title": "State 설계와 분기 설계",
        "summary": "State에 넣을 칸 고르기, 커스텀 Reducer, 요구사항→노드 분해, 다중 갈래 rule 라우터, with_structured_output+Literal LLM 라우터, rule+LLM 혼합 라우터.",
        "use_when": "문의 유형에 따라 처리 경로를 나눌 때",
    },
    {
        "id": "W2-03", "week": 2, "notebook": "03_agent_implementation_three_versions",
        "title": "Agent 구현 3가지 버전",
        "summary": "ToolNode·tools_condition, create_agent = model↔tools 루프. V1 rule 라우팅, V2 Agent 라우팅, V3 rule로 빠르게 + 애매하면 Agent(Agent를 노드로 사용).",
        "use_when": "명확한 요청은 규칙으로, 애매한 요청만 Agent로 보내 비용을 줄일 때",
    },
    {
        "id": "W2-04", "week": 2, "notebook": "04_workflow_patterns",
        "title": "워크플로우 패턴",
        "summary": "Prompt Chaining(단계별 순차), Parallelization(fan-out/fan-in 동시 실행), Routing(유형·복잡도별 경로·모델 선택), 패턴 조합.",
        "use_when": "분석→초안→다듬기처럼 단계가 나뉘거나, 독립적인 검토를 동시에 할 때",
    },
    {
        "id": "W2-05", "week": 2, "notebook": "05_evaluator_optimizer",
        "title": "Evaluator-Optimizer",
        "summary": "Generator가 만들고 Evaluator가 구조화 평가(passed, feedback), 미통과면 피드백과 함께 다시 생성하는 루프. recursion_limit와 GraphRecursionError로 상한 관리. 평가자 여러 명 병렬.",
        "use_when": "광고 문구 심의, 안내문 품질 검사처럼 합격 기준을 정할 수 있는 결과물",
    },
    {
        "id": "W2-06", "week": 2, "notebook": "06_orchestrator_worker",
        "title": "Orchestrator-Worker (Send)",
        "summary": "Orchestrator가 작업 목록을 계획하고 Send로 Worker를 필요한 수만큼 동시에 실행, operator.add로 결과를 모아 Synthesizer가 합친다.",
        "use_when": "처리할 항목 수가 입력마다 달라질 때 (여러 건 일괄 검토, 섹션별 보고서)",
    },
    {
        "id": "W2-07", "week": 2, "notebook": "07_memory",
        "title": "Memory (Checkpointer · Store)",
        "summary": "compile(checkpointer=InMemorySaver())와 thread_id로 같은 대화 이어가기, InMemoryStore(namespace, key)로 세션을 넘어 고객 정보 기억, 노드에서 def node(state, *, store) 로 읽고 쓰기.",
        "use_when": "여러 번 주고받는 상담, 고객별 프로필·선호를 기억해야 할 때",
    },
    {
        "id": "W2-08", "week": 2, "notebook": "08_human_in_the_loop",
        "title": "Human-in-the-Loop",
        "summary": "정적 interrupt_before(항상 멈춤, invoke(None)로 재개), 동적 interrupt(값)(조건부로 멈추고 값 전달, Command(resume=답)로 재개), Command(goto, update)로 노드가 다음 목적지 결정.",
        "use_when": "고액 송금 승인, 고위험 상품 권유처럼 사람이 확인해야 하는 단계",
    },
    {
        "id": "W2-09", "week": 2, "notebook": "09_multi_agent",
        "title": "Multi-Agent (Subgraph · Supervisor)",
        "summary": "Subgraph(컴파일한 그래프를 노드로, State 공유), 브릿지 노드(State가 다를 때 변환), Supervisor(RouteResponse로 다음 워커 선택, 워커는 끝나면 감독자에게 복귀, FINISH로 종료).",
        "use_when": "독립된 하위 업무를 캡슐화하거나, 여러 담당 역할을 감독자가 순서대로 부릴 때",
    },
]

CONCEPT_INDEX = {c["id"]: c for c in CONCEPTS}

# 수업에서 다루지 않았거나 개념만 다룬 것 — 설계·코드에서 쓰지 않습니다.
OUT_OF_SCOPE = [
    "RAG, 벡터DB, 임베딩, 문서 로더·분할 (3주차 이후)",
    "Langfuse 등 관측 도구, MCP, 웹 검색 API, 실제 DB·HTTP 연결",
    "Time Travel(get_state_history, update_state), Network/Handoff — 수업에서 개념만 다룸",
    "create_react_agent, bind_tools로 직접 만든 Tool 루프, HumanInTheLoopMiddleware 등 수업에 없던 API",
    "async/await, 멀티스레드, 파일 저장",
]


def concept_catalog_text() -> str:
    lines = []
    for c in CONCEPTS:
        lines.append(f"- [{c['id']}] {c['week']}주차 {c['notebook'][:2]} {c['title']}: {c['summary']} (언제: {c['use_when']})")
    return "\n".join(lines)


def out_of_scope_text() -> str:
    return "\n".join(f"- {x}" for x in OUT_OF_SCOPE)


# ── 코드 검사용 허용 import ──────────────────────────────────────────
# 값이 None이면 그 모듈에서 무엇이든 import할 수 있고, 집합이면 그 이름만 허용합니다.
ALLOWED_IMPORTS: dict[str, set[str] | None] = {
    "os": None, "re": None, "json": None, "operator": None, "getpass": None,
    "datetime": None, "math": None, "random": None, "uuid": None,
    "dataclasses": None, "typing": None, "typing_extensions": None,
    "pydantic": None,
    "langchain.chat_models": {"init_chat_model"},
    "langchain.agents": {"create_agent"},
    "langchain.agents.middleware": {
        "LLMToolEmulator", "PIIMiddleware", "SummarizationMiddleware",
        "before_model", "after_model", "wrap_model_call", "before_agent", "after_agent",
    },
    "langchain.tools": {"tool"},
    "langchain.messages": None,
    "langchain_core.tools": {"tool"},
    "langchain_core.messages": None,
    "langchain_core.prompts": {"ChatPromptTemplate"},
    "langchain_core.output_parsers": {"StrOutputParser"},
    "langchain_core.runnables": {"RunnablePassthrough", "RunnableLambda"},
    "langgraph.graph": {"StateGraph", "START", "END", "MessagesState"},
    "langgraph.graph.message": {"add_messages"},
    "langgraph.types": {"Send", "Command", "interrupt"},
    "langgraph.checkpoint.memory": {"InMemorySaver"},
    "langgraph.store.memory": {"InMemoryStore"},
    "langgraph.store.base": {"BaseStore"},
    "langgraph.prebuilt": {"ToolNode", "tools_condition"},
    "langgraph.errors": {"GraphRecursionError"},
}

# 코드에 나오면 안 되는 이름 (수업 범위 밖이거나 목업 원칙과 맞지 않음)
FORBIDDEN_NAMES = {
    "create_react_agent": "수업에서는 create_agent를 썼습니다",
    "bind_tools": "Tool은 create_agent 안에서만 씁니다 (LLMToolEmulator가 가로챌 수 있도록)",
    "HumanInTheLoopMiddleware": "사람 확인은 2주차 08의 interrupt()/interrupt_before로 만듭니다",
    "get_state_history": "Time Travel은 수업에서 개념만 다뤘습니다",
    "update_state": "Time Travel은 수업에서 개념만 다뤘습니다",
    "requests": "실제 HTTP 호출은 [API 교체 지점] 주석으로만 안내합니다",
    "subprocess": "외부 프로그램 실행은 허용하지 않습니다",
    "open": "파일 읽기·쓰기는 허용하지 않습니다",
    "asyncio": "async는 수업 범위 밖입니다",
}


# ── 수업 노트북 문법 예시 (코드 작성 프롬프트에 그대로 들어갑니다) ─────────
COURSE_SNIPPETS = r'''
[W2-01] State·노드·엣지 — 노드는 "바꿀 칸만" dict로 반환
```python
# State 정의 — 공유할 데이터의 "칸"
import operator
from typing import Annotated
from typing_extensions import TypedDict
from langgraph.graph import StateGraph, START, END

class InquiryState(TypedDict):
    text: str        # 입력: 고객 문의 원문 (예: "이체 한도를 늘리고 싶어요")
    category: str    # classify 노드가 채움 ("loan"/"general")
    answer: str      # 담당 노드가 채우는 최종 답변
    logs: Annotated[list, operator.add]   # 각 노드가 처리 단계를 append

def classify_node(state: InquiryState):
    cat = "loan" if any(k in state["text"] for k in ["대출", "한도", "금리"]) else "general"
    print(f"  [분류] {cat}")
    return {"category": cat, "logs": [f"분류: {cat}"]}

# 라우팅 함수 — State만 읽고 다음 경로 이름을 반환
def route_by_category(state: InquiryState):
    return state["category"]

builder = StateGraph(InquiryState)
builder.add_node("classify", classify_node)
builder.add_node("loan", loan_desk)
builder.add_node("general", general_desk)
builder.add_edge(START, "classify")
builder.add_conditional_edges("classify", route_by_category,
                              {"loan": "loan", "general": "general"})
builder.add_edge("loan", END)
builder.add_edge("general", END)
app = builder.compile()
```

[W2-02] LLM 라우터 — with_structured_output + Literal로 정해진 값만 받기
```python
from typing import Literal
from pydantic import BaseModel, Field

class RouteDecision(BaseModel):
    category: Literal["loan", "deposit", "card", "general"] = Field(description="""문의 유형:
    - loan: 대출·한도·금리 문의
    - deposit: 예금·적금 문의
    - card: 카드 결제·분실 문의
    - general: 그 밖의 문의""")
    reason: str   # 분류 근거

router_llm = model.with_structured_output(RouteDecision)

def llm_classify_node(state: InquiryState):
    decision = router_llm.invoke(state["text"])
    print(f"  [LLM 분류] {decision.category}: {decision.reason[:40]}")
    return {"category": decision.category, "logs": [f"LLM 분류: {decision.category}"]}
```
rule+LLM 혼합: rule 노드가 키워드로 분류하고, 못 하면 "unknown"을 넣어 LLM 라우터 노드로 보낸다.

[W2-04] LLM 노드 (Chaining 한 단계) — 앞 단계 결과를 프롬프트에 넣는다
```python
from langchain_core.messages import HumanMessage, SystemMessage, AIMessage

def draft_node(state: ReportState):
    prompt = f"""다음 분석을 바탕으로 고객 안내문 초안을 3문장으로 작성하세요.
분석: {state['analysis']}"""
    result = model.invoke([HumanMessage(content=prompt)])
    print("  [초안] 작성 완료")
    return {"draft": result.content}
```
Parallelization: 한 노드에서 add_edge를 여러 번(fan-out), 여러 노드에서 한 노드로(fan-in).
여러 병렬 노드가 같은 칸에 쓰면 그 칸에 Reducer(operator.add)가 있어야 한다.
```python
builder.add_edge("distribute", "risk_check")
builder.add_edge("distribute", "policy_check")
builder.add_edge(["risk_check", "policy_check"], "aggregate")
```

[W1-03 + W1-05 + W1-06] 사내 API Tool + LLMToolEmulator + Agent
```python
from langchain_core.tools import tool
from langchain.agents import create_agent
from langchain.agents.middleware import LLMToolEmulator

@tool
def get_account_balance(account_number: str) -> str:
    """계좌번호로 계정계 시스템에서 현재 잔액을 조회합니다.
    반환 형식: 계좌번호, 상품명, 잔액(원), 조회 시각을 담은 JSON 문자열"""
    # [API 교체 지점] 계정계 잔액 조회 API
    # 실제 연동 시: 잔액 조회 API 응답을 문자열로 반환하고 EMULATED_TOOLS에서 이 이름을 뺍니다.
    return "실제 API 연동 전입니다. LLMToolEmulator가 결과를 대신 만듭니다."

# Emulator가 가로챌 Tool 목록 — 실제 API로 바꾼 Tool은 여기서 뺍니다
EMULATED_TOOLS = ["get_account_balance"]

balance_agent = create_agent(
    model=model,
    tools=[get_account_balance],
    middleware=[LLMToolEmulator(tools=EMULATED_TOOLS, model=MODEL_NAME)],
    system_prompt="당신은 KB 은행 상담 보조 Agent입니다. 잔액은 반드시 Tool로 조회하세요.",
)

# (a) 노드 함수 안에서 Agent를 부르고, 필요한 값만 State에 옮긴다
def balance_node(state: ConsultState):
    result = balance_agent.invoke({"messages": [HumanMessage(content=f"{state['account']} 잔액을 조회해 주세요.")]})
    answer = result["messages"][-1].content
    print("  [잔액 조회] 완료")
    return {"answer": answer, "logs": ["잔액 조회"]}

# (b) response_format으로 구조화된 값을 받는다 (1주차 06)
class BalanceInfo(BaseModel):
    balance: int = Field(description="잔액 (단위: 원)")
    product: str = Field(description="상품명")

info_agent = create_agent(model=model, tools=[get_account_balance],
                          middleware=[LLMToolEmulator(tools=EMULATED_TOOLS, model=MODEL_NAME)],
                          response_format=BalanceInfo,
                          system_prompt="계좌 잔액을 Tool로 조회해 정리하세요.")
info = info_agent.invoke({"messages": [HumanMessage(content="110-1234-5678 잔액")]})["structured_response"]
print(info.balance, info.product)

# (c) Agent를 그대로 노드로 등록 (2주차 03 V3) — State에 messages 칸(add_messages)이 있어야 한다
builder.add_node("agent", balance_agent)
```

[W1-05] 입력 가드레일과 개인정보 마스킹 (create_agent의 middleware 목록에 함께 넣는다)
```python
from langchain.agents.middleware import PIIMiddleware, before_agent

phone_masking = PIIMiddleware(pii_type="phone_number",
                              detector=r"\b(010)[-\s]?(\d{3,4})[-\s]?(\d{4})\b",
                              strategy="mask", apply_to_input=True)

@before_agent(can_jump_to=["end"])
def input_guardrail(state, runtime):
    msg = state["messages"][-1]
    if msg.type == "human" and any(k in msg.content for k in ["대포통장", "허위서류"]):
        return {"messages": [{"role": "assistant", "content": "관련 법규상 안내가 어렵습니다."}], "jump_to": "end"}
    return None

guarded_agent = create_agent(model=model, tools=[...],
                             middleware=[input_guardrail, phone_masking,
                                         LLMToolEmulator(tools=EMULATED_TOOLS, model=MODEL_NAME)],
                             system_prompt="...")
```

[W2-05] Evaluator-Optimizer 루프
```python
class EvaluationResult(BaseModel):
    passed: bool = Field(description="기준을 모두 지키면 True — 라우팅 기준")
    feedback: str = Field(description="미통과 시 구체적인 개선 요청")

evaluator_llm = model.with_structured_output(EvaluationResult)
EVAL_PROMPT = """다음 기준으로 안내문을 평가하세요.
1. 금리·수수료 수치가 명확히 표시됨
2. '무조건', '확정 수익' 같은 단정적 표현이 없음"""
MAX_ITERATIONS = 3

def generator(state: DraftState):
    if not state["draft"]:
        prompt = f"'{state['product']}' 안내문을 2줄로 작성하세요."
    else:
        prompt = f"피드백을 반영해 수정하세요.\n현재 문구: {state['draft']}\n피드백: {state['feedback']}"
    result = model.invoke([HumanMessage(content=prompt)])
    return {"draft": result.content, "iteration": state["iteration"] + 1}

def evaluator(state: DraftState):
    r = evaluator_llm.invoke(f"{EVAL_PROMPT}\n\n안내문:\n{state['draft']}")
    print(f"  [평가] {'통과' if r.passed else '미통과'}: {r.feedback[:40]}")
    return {"passed": r.passed, "feedback": r.feedback}

def route_eval(state: DraftState):
    if state["passed"] or state["iteration"] >= MAX_ITERATIONS:
        return "done"
    return "retry"

builder.add_conditional_edges("evaluator", route_eval, {"done": END, "retry": "generator"})
RECURSION_LIMIT = 10   # 루프 그래프의 최대 단계 수 — 넘으면 GraphRecursionError
```

[W2-06] Orchestrator-Worker — Send로 Worker를 필요한 수만큼
```python
from langgraph.types import Send

class Task(BaseModel):
    title: str
    description: str

class Plan(BaseModel):
    tasks: list[Task]

planner_llm = model.with_structured_output(Plan)

class ReviewState(TypedDict):
    request: str                               # 입력
    plan: Plan                                 # orchestrator 노드가 채움
    results: Annotated[list, operator.add]     # 각 worker 결과를 모음 (Reducer 필수)
    final_report: str                          # synthesizer 노드가 채움

class WorkerState(TypedDict):
    task: Task                                 # Send가 넘겨주는 작업 1개

def orchestrator(state: ReviewState):
    plan = planner_llm.invoke(f"다음 요청을 처리할 작업 목록을 만드세요: {state['request']}")
    return {"plan": plan}

def assign_workers(state: ReviewState):
    return [Send("worker", {"task": t}) for t in state["plan"].tasks]

def worker(state: WorkerState):
    r = model.invoke([HumanMessage(content=f"{state['task'].title}: {state['task'].description}")])
    return {"results": [f"## {state['task'].title}\n{r.content}"]}

builder.add_conditional_edges("orchestrator", assign_workers, ["worker"])
builder.add_edge("worker", "synthesizer")
```

[W2-07] Memory — Checkpointer(thread_id)와 Store
```python
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.store.memory import InMemoryStore
from langgraph.store.base import BaseStore

customer_store = InMemoryStore()
customer_store.put(("customers",), "C-1024", {"name": "김민준", "grade": "VIP"})   # 예시 고객 카드

def personalized_node(state: ChatState, *, store: BaseStore):
    item = store.get(("customers",), state["customer_id"])
    profile = item.value if item else {}
    system = SystemMessage(content=f"고객 등급: {profile.get('grade', '일반')}")
    return {"messages": [model.invoke([system] + state["messages"])]}

app = builder.compile(checkpointer=InMemorySaver(), store=customer_store)
# 실행할 때 config를 함께 넘긴다: {"configurable": {"thread_id": "session-1"}}
```

[W2-08] Human-in-the-Loop — 동적 interrupt + Command(goto)
```python
from langgraph.types import interrupt, Command
from langgraph.checkpoint.memory import InMemorySaver

def review(state: TransferState) -> Command[Literal["execute", "reject_notice"]]:
    if state["amount"] < 10_000_000:
        return Command(goto="execute", update={"approval": "자동 승인"})
    decision = interrupt({
        "message": f"{state['amount']:,}원 송금 요청입니다. 승인하시겠습니까?",
        "options": ["yes", "no"],
        "amount": state["amount"],
    })
    if decision == "yes":
        return Command(goto="execute", update={"approval": "담당자 승인"})
    return Command(goto="reject_notice", update={"approval": "담당자 반려"})

# review → execute/reject_notice 엣지는 그리지 않는다 (Command가 정함)
app = builder.compile(checkpointer=InMemorySaver())

config = {"configurable": {"thread_id": "transfer-001"}}
result = app.invoke(SAMPLE_INPUT, config)
if "__interrupt__" in result:
    print("[담당자 화면]", result["__interrupt__"][0].value["message"])
    result = app.invoke(Command(resume="yes"), config)
```
정적 방식: app = builder.compile(checkpointer=InMemorySaver(), interrupt_before=["transfer"]) → 재개는 app.invoke(None, config)

[W2-09] Supervisor와 Subgraph
```python
class RouteResponse(BaseModel):
    next: Literal["researcher", "writer", "FINISH"]
    reason: str

supervisor_llm = model.with_structured_output(RouteResponse)

class TeamState(TypedDict):
    messages: Annotated[list, add_messages]   # 감독자와 워커의 작업 기록
    next: str                                 # supervisor가 고른 다음 담당

def supervisor_node(state: TeamState):
    decision = supervisor_llm.invoke([SystemMessage(content=SUPERVISOR_PROMPT)] + state["messages"])
    print(f"  [Supervisor] -> {decision.next}")
    return {"next": decision.next}

def researcher_node(state: TeamState):
    r = model.invoke([SystemMessage(content="당신은 여신 자료 조사 담당입니다."), *state["messages"]])
    return {"messages": [AIMessage(content=r.content, name="researcher")]}

builder.add_edge(START, "supervisor")
for w in ["researcher", "writer"]:
    builder.add_edge(w, "supervisor")          # 워커는 끝나면 감독자에게 보고
builder.add_conditional_edges("supervisor", lambda s: s["next"],
                              {"researcher": "researcher", "writer": "writer", "FINISH": END})

# Subgraph: 컴파일한 그래프를 노드로 등록 (부모 State에 자식이 쓰는 칸이 모두 있어야 함)
screening_subgraph = screening_builder.compile()
builder.add_node("screening", screening_subgraph)
```
'''
