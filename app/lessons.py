"""수업 개념 읽기 자료 — 1~2주차 개념마다 개념 설명, 핵심 용어, 단계별 코드 설명, 주의할 점.

그림(figure)은 web/js/figures.js에 개념 id별로 그립니다.
steps는 (코드 조각, 설명) 목록입니다. 조각을 위에서부터 읽으면 그 개념의 대표 코드가 됩니다.
AI 튜터도 이 자료를 수업 노트북(app/course_kb.json)과 함께 답의 근거로 씁니다.
"""

LESSONS: dict[str, dict] = {
    # ── 1주차 · LangChain ─────────────────────────────────────────
    "W1-01": {
        "hook": "모델을 한 줄로 만들고, 메시지 목록을 넣어 세 가지 방식으로 부릅니다.",
        "keywords": ["init_chat_model", "invoke", "stream", "batch", "SystemMessage", "temperature"],
        "intro": "LLM을 쓰는 모든 코드는 '모델 만들기 → 메시지 넣기 → 답 받기' 세 단계로 이루어집니다. "
                 "모델에게 주는 입력은 문장 하나가 아니라 **메시지 목록**이고, 목록 안에서 역할(시스템·사용자·AI)을 나눠 적습니다. "
                 "답을 받는 방법은 상황에 따라 세 가지(invoke · stream · batch) 중에서 고릅니다.",
        "points": [
            "`init_chat_model(\"gpt-4o-mini\")` 한 줄로 모델을 만듭니다. 다른 회사 모델로 바꿀 때도 이름만 바꿉니다.",
            "`invoke`는 완성된 답 하나, `stream`은 글자가 나오는 대로, `batch`는 여러 질문을 한 번에 처리합니다.",
            "대화는 메시지 목록입니다. `SystemMessage`로 역할과 규칙을, `HumanMessage`로 질문을, `AIMessage`로 이전 답을 넣습니다.",
            "모델은 이전 대화를 스스로 기억하지 않습니다. 이어서 대화하려면 이전 메시지를 목록에 함께 넣어야 합니다.",
            "`temperature`가 낮으면 일관된 답, 높으면 다양한 답이 나옵니다. `max_tokens`는 답의 최대 길이입니다.",
        ],
        "terms": [
            ["init_chat_model", "모델 이름으로 채팅 모델을 만드는 함수"],
            ["invoke / stream / batch", "한 번에 / 실시간으로 / 여러 건을 한꺼번에 호출"],
            ["SystemMessage", "모델에게 역할·규칙을 알려 주는 메시지"],
            ["HumanMessage · AIMessage", "사용자 질문 · 모델의 답"],
            ["temperature", "답의 다양성 조절 (0이면 가장 일관됨)"],
        ],
        "steps": [
            ('''from langchain.chat_models import init_chat_model
from langchain_core.messages import SystemMessage, HumanMessage

model = init_chat_model("gpt-4o-mini", temperature=0)''',
             "모델을 만듭니다. 첫 인자는 모델 이름이고, `temperature=0`은 '같은 질문에는 최대한 같은 답'을 뜻합니다. "
             "예금 상담처럼 정확성이 중요한 업무는 0에 가깝게 둡니다."),
            ('''messages = [
    SystemMessage(content="당신은 KB 은행 예금 상담사입니다. 존댓말로 3문장 이내로 답합니다."),
    HumanMessage(content="정기예금과 적금의 차이가 뭔가요?"),
]
answer = model.invoke(messages)          # 완성된 답 하나
print(answer.content)''',
             "메시지 목록을 만들어 `invoke`로 보냅니다. `SystemMessage`는 상담사의 역할과 말투 규칙, `HumanMessage`는 고객 질문입니다. "
             "돌아오는 값은 `AIMessage`이고, 글자는 `.content`에 들어 있습니다."),
            ('''for chunk in model.stream("적금 만기 해지 절차를 알려 주세요"):   # 실시간
    print(chunk.content, end="")''',
             "`stream`은 답을 조각(chunk) 단위로 돌려줍니다. 챗봇 화면에서 글자가 타이핑되듯 바로바로 보여 줄 때 씁니다."),
            ('''results = model.batch(["예금자보호 한도는?", "중도해지 이율은?"])  # 여러 건''',
             "`batch`는 질문 목록을 받아 한꺼번에 처리하고, 답도 같은 순서의 목록으로 돌려줍니다. 고객 문의 수십 건을 일괄 분류할 때 편리합니다."),
        ],
        "pitfalls": [
            "멀티턴 대화에서 이전 `AIMessage`를 빼고 보내면 모델은 앞 대화를 모릅니다.",
            "`max_tokens`를 너무 작게 잡으면 답이 중간에 끊깁니다.",
            "규정 해석처럼 정확해야 하는 업무에 높은 `temperature`를 쓰면 답이 매번 달라집니다.",
        ],
    },
    "W1-02": {
        "hook": "프롬프트를 틀로 만들어 두고, prompt | model | parser 로 잇습니다.",
        "keywords": ["ChatPromptTemplate", "StrOutputParser", "LCEL", "RunnablePassthrough", "RunnableLambda"],
        "intro": "같은 형식의 요청을 값만 바꿔 반복할 때, 매번 문장을 새로 쓰지 않고 **빈칸이 있는 틀(Prompt Template)**을 만들어 둡니다. "
                 "그리고 '틀 채우기 → 모델 호출 → 글자만 꺼내기'를 `|` 기호로 이어 하나의 체인으로 만듭니다. "
                 "이렇게 부품을 파이프로 잇는 문법을 LCEL이라고 합니다.",
        "points": [
            "`ChatPromptTemplate`은 `{product}` 같은 빈칸이 있는 프롬프트 틀입니다. 값만 바꿔 같은 형식의 요청을 반복합니다.",
            "`StrOutputParser`는 모델의 답(AIMessage)에서 글자만 꺼냅니다.",
            "`prompt | model | parser`처럼 `|`로 이으면 앞 단계의 결과가 다음 단계의 입력으로 자동 전달됩니다(LCEL 체인).",
            "`RunnablePassthrough.assign()`은 입력에 없는 값(오늘 날짜, 지점명 등)을 체인 중간에 추가합니다.",
            "`RunnableLambda`로 직접 만든 파이썬 함수를 체인의 한 단계로 끼울 수 있습니다.",
        ],
        "terms": [
            ["ChatPromptTemplate", "빈칸 {변수}가 있는 프롬프트 틀"],
            ["StrOutputParser", "AIMessage → 문자열"],
            ["LCEL ( | )", "컴포넌트를 파이프로 이어 체인 만들기"],
            ["RunnablePassthrough.assign", "입력에 값 추가"],
            ["RunnableLambda", "내 함수를 체인 단계로"],
        ],
        "steps": [
            ('''from langchain_core.prompts import ChatPromptTemplate
from langchain_core.output_parsers import StrOutputParser

prompt = ChatPromptTemplate.from_messages([
    ("system", "당신은 KB 은행 상품 안내 담당입니다. 3문장으로 쉽게 설명합니다."),
    ("human", "{product}을(를) {target}에게 소개해 주세요."),
])''',
             "프롬프트 틀을 만듭니다. `(\"system\", ...)`은 역할과 규칙, `(\"human\", ...)`은 요청 문장입니다. "
             "`{product}`, `{target}`이 나중에 값으로 채워질 빈칸입니다."),
            ('''chain = prompt | model | StrOutputParser()''',
             "세 부품을 `|`로 잇습니다. prompt가 빈칸을 채워 메시지 목록을 만들고 → model이 AIMessage를 만들고 → StrOutputParser가 글자만 꺼냅니다."),
            ('''print(chain.invoke({"product": "KB 청년도약계좌", "target": "사회초년생"}))
print(chain.invoke({"product": "KB 골드바", "target": "은퇴 준비 고객"}))''',
             "체인을 부를 때는 빈칸 이름을 key로 하는 dict를 넘깁니다. 틀은 그대로 두고 값만 바꿔 여러 상품의 안내문을 같은 형식으로 만듭니다."),
            ('''from langchain_core.runnables import RunnablePassthrough

chain2 = RunnablePassthrough.assign(branch=lambda x: "강남지점") | prompt2 | model | StrOutputParser()''',
             "`RunnablePassthrough.assign`은 입력 dict를 그대로 넘기면서 `branch` 같은 값을 하나 더 붙입니다. "
             "사용자가 매번 적지 않아도 되는 지점명·날짜를 체인이 자동으로 채울 때 씁니다."),
        ],
        "pitfalls": [
            "템플릿 빈칸 이름과 invoke에 넘기는 dict의 key가 다르면 오류(KeyError)가 납니다.",
            "parser를 빼면 결과가 문자열이 아니라 AIMessage로 나옵니다 (`.content`로 꺼내야 함).",
            "어조를 바꾸고 싶으면 human이 아니라 system 쪽 지시를 고칩니다.",
        ],
    },
    "W1-03": {
        "hook": "@tool로 사내 기능을 만들고, Agent가 필요할 때 스스로 골라 씁니다.",
        "keywords": ["@tool", "docstring", "create_agent", "tool_calls", "system_prompt", "InMemorySaver"],
        "intro": "LLM은 글을 쓰는 데는 능하지만 실제 금리나 잔액은 모릅니다. 그래서 금리 조회 같은 기능을 **Tool**로 만들어 주고, "
                 "LLM이 질문을 보고 '이 Tool을 이 값으로 불러 달라'고 요청하게 합니다. "
                 "이렇게 스스로 판단해 Tool을 쓰고 결과를 보고 답하는 것이 **Agent**입니다.",
        "points": [
            "`@tool`을 붙이면 함수가 Tool이 됩니다. 이름·설명(docstring)·인자 스키마가 LLM에게 전달됩니다.",
            "LLM은 docstring을 읽고 어떤 Tool을 쓸지 고릅니다. 설명이 모호하면 엉뚱한 Tool을 고릅니다.",
            "`create_agent(model, tools, system_prompt)`로 Agent를 만듭니다. Agent는 필요하면 Tool을 부르고, 필요 없으면 바로 답합니다.",
            "메시지 흐름: HumanMessage → AIMessage(tool_calls) → ToolMessage → AIMessage(최종 답).",
            "`checkpointer=InMemorySaver()`와 `thread_id`를 주면 같은 대화를 이어서 기억합니다.",
        ],
        "terms": [
            ["@tool", "함수를 LLM이 부를 수 있는 Tool로 등록"],
            ["docstring", "Tool 선택의 근거가 되는 설명"],
            ["create_agent", "모델 + Tool + 지시문으로 Agent 생성"],
            ["tool_calls", "AIMessage 안의 'Tool을 이렇게 불러 달라'는 요청"],
            ["ToolMessage", "Tool 실행 결과를 담아 LLM에게 돌려주는 메시지"],
        ],
        "steps": [
            ('''from langchain_core.tools import tool
from langchain.agents import create_agent

@tool
def get_product_rate(product_name: str) -> str:
    """예금·적금·대출 상품명으로 현재 적용 금리를 조회합니다."""
    rates = {"정기예금": "연 3.2%", "신용대출": "연 5.8%"}
    return rates.get(product_name, "해당 상품을 찾을 수 없습니다.")''',
             "평범한 파이썬 함수에 `@tool`을 붙이면 Tool이 됩니다. LLM은 함수 안의 코드를 보지 않고 "
             "**함수 이름, 인자(product_name: str), 큰따옴표 세 개 안의 설명(docstring)**만 봅니다. 그래서 docstring을 구체적으로 씁니다."),
            ('''agent = create_agent(
    model=model,
    tools=[get_product_rate],
    system_prompt="당신은 KB 은행 상담 Agent입니다. 금리는 반드시 Tool로 조회하세요.",
)''',
             "모델, 쓸 수 있는 Tool 목록, 지시문을 넘겨 Agent를 만듭니다. `tools=[...]`에 넣은 Tool만 쓸 수 있습니다."),
            ('''result = agent.invoke({"messages": [{"role": "user", "content": "정기예금 금리 알려줘"}]})''',
             "Agent에게는 `{\"messages\": [...]}` 형태로 질문을 넘깁니다. 안에서 LLM 판단 → Tool 실행 → LLM 최종 답이 자동으로 돌아갑니다."),
            ('''for msg in result["messages"]:
    print(msg.type, getattr(msg, "tool_calls", "") or msg.content[:40])
# human  정기예금 금리 알려줘
# ai     [{'name': 'get_product_rate', 'args': {'product_name': '정기예금'}}]
# tool   연 3.2%
# ai     정기예금 금리는 연 3.2%입니다.''',
             "결과의 메시지를 차례로 보면 Agent가 일한 과정이 보입니다. AI가 `tool_calls`로 호출을 요청하고, "
             "Tool 결과가 ToolMessage로 붙고, AI가 그 결과로 최종 답을 씁니다."),
        ],
        "pitfalls": [
            "docstring을 대충 쓰면 비슷한 Tool 사이에서 잘못 고릅니다.",
            "Tool을 만들고 `tools=[...]` 목록에 넣지 않으면 Agent가 쓰지 못합니다.",
            "질문마다 다른 `thread_id`를 주면 앞 대화를 기억하지 못합니다.",
        ],
    },
    "W1-04": {
        "hook": "LLM의 답을 정해진 칸(구조체)으로 받아 코드가 바로 씁니다.",
        "keywords": ["BaseModel", "Field", "Literal", "with_structured_output"],
        "intro": "LLM의 답이 자유로운 문장이면 사람은 읽기 좋지만, 프로그램은 '분류가 무엇인지'를 문장에서 다시 찾아내야 합니다. "
                 "**Structured Output**은 처음부터 '분류·긴급도·요약' 같은 칸을 정해 두고 LLM이 그 칸만 채우게 하는 방법입니다. "
                 "결과를 `r.category`처럼 바로 꺼내 다음 단계(분기·저장)에 쓸 수 있습니다.",
        "points": [
            "Pydantic `BaseModel`로 받고 싶은 칸(필드)을 정합니다.",
            "`Literal[\"loan\", \"card\"]`처럼 선택지를 정하면 그 값 중 하나만 받습니다.",
            "`Field(description=...)`은 그 칸에 무엇을 채울지 LLM에게 알려 주는 설명입니다.",
            "`model.with_structured_output(구조체)`로 부르면 결과가 구조체 객체로 나옵니다 (`result.category`).",
            "구조체는 '형식'을, 프롬프트는 '판단 기준'(예: LTV 70% 초과는 고위험)을 담당합니다.",
        ],
        "terms": [
            ["BaseModel", "받고 싶은 결과의 칸 목록"],
            ["Literal", "허용 값 목록 — 분류·등급에 사용"],
            ["Field(description)", "칸마다 LLM에게 주는 설명"],
            ["with_structured_output", "모델이 구조체 형식으로만 답하게 함"],
        ],
        "steps": [
            ('''from typing import Literal
from pydantic import BaseModel, Field

class InquiryResult(BaseModel):
    category: Literal["loan", "card", "deposit", "etc"] = Field(description="문의 업무 분류")
    urgency: Literal["높음", "보통", "낮음"] = Field(description="처리 긴급도")
    summary: str = Field(description="문의 내용 한 줄 요약")''',
             "받고 싶은 결과의 모양을 클래스로 정합니다. 한 줄이 칸 하나입니다. "
             "`Literal[...]`은 '이 중 하나만', `str`은 '자유 문장'이고, `Field(description=...)`은 LLM이 읽는 칸 설명입니다. "
             "어디에도 안 맞는 문의를 위해 `\"etc\"` 같은 선택지를 둡니다."),
            ('''classifier = model.with_structured_output(InquiryResult)''',
             "모델에 구조체를 씌웁니다. 이렇게 만든 `classifier`는 항상 InquiryResult 모양으로만 답합니다."),
            ('''r = classifier.invoke("카드를 잃어버렸어요. 바로 정지해 주세요!")
print(r.category, r.urgency, r.summary)   # card 높음 카드 분실 정지 요청''',
             "결과는 문장이 아니라 객체입니다. `r.category`처럼 점(.)으로 칸을 꺼냅니다. "
             "이 값을 if 문이나 그래프의 분기 조건에 그대로 쓸 수 있습니다."),
        ],
        "pitfalls": [
            "선택지에 없는 업무가 들어오면 억지로 가장 가까운 값에 넣습니다 — '기타' 같은 선택지를 두세요.",
            "Field 설명이 모호하면 엉뚱한 내용이 채워집니다.",
            "복잡한 업무 규정을 Literal에 넣으려 하지 말고 프롬프트에 문장으로 적습니다.",
        ],
    },
    "W1-05": {
        "hook": "Agent 앞뒤에 검문소를 둡니다 — 목업 Tool, 개인정보 가리기, 금지 요청 차단.",
        "keywords": ["LLMToolEmulator", "PIIMiddleware", "SummarizationMiddleware", "before_agent", "after_agent"],
        "intro": "**Middleware**는 Agent가 일하는 앞뒤에 끼워 넣는 검문소입니다. Agent 코드를 고치지 않고도 "
                 "'금지 요청은 바로 거절', '전화번호는 가리기', '사내 API가 없으면 결과를 흉내 내기' 같은 규칙을 덧붙일 수 있습니다. "
                 "금융 업무에서 꼭 필요한 안전장치(Guardrails)를 이 방법으로 만듭니다.",
        "points": [
            "Middleware는 Agent의 모델 호출 전후에 끼어드는 코드입니다. `create_agent(..., middleware=[...])`로 붙입니다.",
            "`LLMToolEmulator`는 실제 API 없이 Tool 결과를 LLM이 그럴듯하게 만들어 줍니다. 사내 API 연동 전 시연에 씁니다.",
            "`PIIMiddleware`는 전화번호·주민번호 같은 개인정보를 정규식으로 찾아 가립니다. 입력과 출력 모두에 적용할 수 있습니다.",
            "`SummarizationMiddleware`는 대화가 길어지면 오래된 메시지를 요약해 메시지 수를 일정하게 유지합니다.",
            "Guardrails: `@before_agent(can_jump_to=[\"end\"])`로 금지 요청을 바로 끝내고, `@after_agent`로 답을 검증합니다.",
        ],
        "terms": [
            ["LLMToolEmulator", "Tool 결과를 LLM이 대신 생성 (목업)"],
            ["PIIMiddleware", "개인정보 탐지·마스킹"],
            ["SummarizationMiddleware", "긴 대화를 요약해 압축"],
            ["before_agent / after_agent", "Agent 실행 전 입력 검사 / 실행 후 출력 검증"],
            ["can_jump_to=[\"end\"]", "차단하면 Agent를 바로 끝낼 수 있게 허용"],
        ],
        "steps": [
            ('''from langchain.agents import create_agent
from langchain.agents.middleware import LLMToolEmulator, PIIMiddleware, before_agent

@before_agent(can_jump_to=["end"])
def block_illegal(state, runtime):
    text = state["messages"][-1].content
    if any(k in text for k in ["대포통장", "허위서류"]):
        return {"messages": [{"role": "assistant", "content": "관련 법규상 안내가 어렵습니다."}],
                "jump_to": "end"}
    return None''',
             "Agent가 일을 시작하기 **전에** 도는 검문소입니다. 마지막 메시지(고객 질문)에 금지어가 있으면 거절 답을 넣고 "
             "`\"jump_to\": \"end\"`로 바로 끝냅니다. 문제가 없으면 `None`을 돌려줘 그대로 통과시킵니다. "
             "끝으로 건너뛰려면 데코레이터에 `can_jump_to=[\"end\"]`가 꼭 있어야 합니다."),
            ('''agent = create_agent(
    model=model,
    tools=[get_account_balance],
    middleware=[
        block_illegal,
        PIIMiddleware(pii_type="phone_number", detector=r"010[-\\s]?\\d{3,4}[-\\s]?\\d{4}",
                      strategy="mask", apply_to_input=True),
        LLMToolEmulator(tools=["get_account_balance"]),   # 실제 API 대신 LLM이 결과 생성
    ],
)''',
             "`middleware=[...]` 목록에 검문소를 차례로 넣습니다. `PIIMiddleware`는 정규식(detector)으로 휴대폰 번호를 찾아 가리고(`strategy=\"mask\"`), "
             "`LLMToolEmulator`는 `get_account_balance`를 실제로 실행하지 않고 LLM이 그럴듯한 잔액 결과를 만들게 합니다. "
             "나중에 사내 API가 준비되면 Emulator 목록에서 이름만 빼면 됩니다."),
        ],
        "pitfalls": [
            "입력만 가리면 Agent가 조회해 온 계좌번호가 답에 그대로 나옵니다 — 출력 마스킹도 필요합니다.",
            "`can_jump_to=[\"end\"]` 없이 차단 신호를 보내면 Agent가 그대로 계속 실행됩니다.",
            "LLMToolEmulator의 결과는 지어낸 값입니다. 실제 업무 데이터로 믿으면 안 됩니다.",
        ],
    },
    "W1-06": {
        "hook": "Agent의 최종 결과를 칸으로 받고, 세션을 넘어 기억할 것은 Store에 둡니다.",
        "keywords": ["response_format", "structured_response", "InMemoryStore", "namespace", "StructuredOutputValidationError"],
        "intro": "04에서 배운 Structured Output을 Agent에 붙이면, Agent가 Tool로 정보를 모은 뒤 **정해진 칸으로 정리한 결과**를 돌려줍니다. "
                 "또 하나는 **Store**입니다. 대화가 끝나도 남아야 하는 고객 선호·상담 이력 같은 정보를 "
                 "'폴더(namespace) + 이름(key)'으로 저장해 두고 다음 상담에서 꺼내 씁니다.",
        "points": [
            "`create_agent(..., response_format=구조체)`로 만들면 Tool로 모은 정보를 구조체로 정리해 줍니다. `result[\"structured_response\"]`로 꺼냅니다.",
            "`InMemoryStore`는 세션을 넘어 남는 장기 기억입니다. `(namespace, key) → value` 구조입니다.",
            "`put`(저장), `get`(한 건 조회, 없으면 None), `search`(namespace 전체), `delete`(삭제)를 씁니다.",
            "namespace를 `(고객ID, 카테고리)`처럼 설계하면 고객별·용도별로 깔끔하게 나뉩니다.",
            "모델이 Literal에 없는 값을 내면 `StructuredOutputValidationError`가 납니다 — 선택지·프롬프트를 보강하거나 try/except로 처리합니다.",
        ],
        "terms": [
            ["response_format", "Agent 최종 결과의 구조체"],
            ["structured_response", "구조화된 결과가 담기는 키"],
            ["InMemoryStore", "namespace/key/value 장기 기억"],
            ["InMemorySaver vs Store", "대화 이어가기 vs 세션을 넘는 기억"],
        ],
        "steps": [
            ('''from pydantic import BaseModel, Field
from langchain.agents import create_agent

class LoanReview(BaseModel):
    risk_level: str = Field(description="위험 등급: 저위험/중위험/고위험")
    opinion: str = Field(description="심사 의견 2문장")''',
             "Agent가 마지막에 채워 줄 칸을 정합니다. 여신 심사 결과를 '위험 등급'과 '의견' 두 칸으로 받습니다."),
            ('''review_agent = create_agent(
    model=model,
    tools=[get_credit_score, calc_dsr],
    response_format=LoanReview,
    system_prompt="신용점수와 DSR을 Tool로 조회한 뒤 심사 의견을 정리하세요.",
)''',
             "`response_format=LoanReview`를 넘기면 Agent는 Tool(신용점수·DSR 조회)을 다 쓴 뒤 결과를 LoanReview 모양으로 정리합니다."),
            ('''result = review_agent.invoke({"messages": [{"role": "user", "content": "고객 C-1024 신용대출 5천만원 심사"}]})
review = result["structured_response"]
print(review.risk_level, review.opinion)''',
             "정리된 결과는 마지막 메시지가 아니라 `result[\"structured_response\"]`에 들어 있습니다. 꺼낸 뒤 `review.risk_level`처럼 칸을 씁니다."),
            ('''from langgraph.store.memory import InMemoryStore

store = InMemoryStore()
store.put(("C-1024", "preferences"), "contact", {"channel": "문자", "time": "오후"})
item = store.get(("C-1024", "preferences"), "contact")
print(item.value if item else "저장된 정보 없음")''',
             "Store는 `(namespace, key) → value`로 저장합니다. namespace는 폴더처럼 `(고객ID, 용도)`로 나누고, key는 그 안의 이름입니다. "
             "`get`은 없으면 `None`을 돌려주므로 `.value`를 꺼내기 전에 확인합니다."),
        ],
        "pitfalls": [
            "`result[\"messages\"][-1].content`가 아니라 `result[\"structured_response\"]`에서 꺼내야 합니다.",
            "`store.get`은 없으면 None을 돌려줍니다 — `.value` 전에 확인하세요.",
            "InMemoryStore는 프로그램을 끄면 사라집니다. 실무에서는 DB를 씁니다.",
        ],
    },
    # ── 2주차 · LangGraph ─────────────────────────────────────────
    "W2-01": {
        "hook": "State(작업지시서)가 Node(작업자) 사이를 Edge(컨베이어 벨트)를 따라 흐릅니다.",
        "keywords": ["StateGraph", "TypedDict", "add_node", "add_edge", "START/END", "Reducer", "add_conditional_edges"],
        "intro": "LangGraph는 업무 흐름을 **그래프**로 그립니다. 업무 처리에 필요한 정보를 담은 작업지시서가 **State**, "
                 "지시서를 받아 자기 일을 하는 담당자가 **Node**, 다음 담당자에게 넘기는 길이 **Edge**입니다. "
                 "조건에 따라 길이 갈라지는 곳은 **조건부 엣지**로 만듭니다.",
        "points": [
            "State는 노드들이 함께 보는 작업지시서입니다. `TypedDict`로 칸(키)을 정합니다.",
            "노드는 State를 받아 일을 하고 **바꿀 칸만** dict로 반환합니다. 나머지 칸은 그대로 유지됩니다.",
            "`add_node`로 노드를 등록하고 `add_edge`로 순서를 잇습니다. `START`에서 시작해 `END`에서 끝납니다. `compile()` 후 `invoke`로 실행합니다.",
            "같은 칸에 다시 쓰면 기본은 덮어쓰기입니다. 쌓으려면 `Annotated[list, operator.add]`, 메시지는 `add_messages` Reducer를 씁니다.",
            "조건부 엣지: 라우팅 함수가 State를 읽고 경로 이름(문자열)을 반환하면 `path_map`이 그 이름을 노드로 연결합니다.",
        ],
        "terms": [
            ["State (TypedDict)", "노드들이 공유하는 데이터 칸"],
            ["Node", "State → 바꿀 칸 dict를 반환하는 함수"],
            ["add_edge / START / END", "고정된 다음 순서 / 시작 / 끝"],
            ["Reducer", "같은 칸에 쓸 때 합치는 규칙 (덮어쓰기·누적)"],
            ["add_conditional_edges", "라우팅 함수 결과로 다음 노드 선택"],
        ],
        "steps": [
            ('''import operator
from typing import Annotated
from typing_extensions import TypedDict
from langgraph.graph import StateGraph, START, END

class WithdrawState(TypedDict):
    amount: int                               # 입력: 출금 금액
    result: str                               # 처리 결과
    logs: Annotated[list, operator.add]       # 단계 기록 (누적)''',
             "작업지시서(State)의 칸을 정합니다. `amount`, `result`는 쓰면 덮어쓰는 칸이고, "
             "`logs`는 `operator.add` Reducer를 붙여 노드마다 남긴 기록이 **이어 붙는** 칸입니다."),
            ('''def check_request(state: WithdrawState):
    return {"logs": [f"요청 확인: {state['amount']:,}원"]}

def auto_approve(state: WithdrawState):
    return {"result": "자동 승인", "logs": ["자동 승인"]}

def manual_review(state: WithdrawState):
    return {"result": "관리자 확인 필요", "logs": ["관리자 확인"]}''',
             "노드는 State를 받아 **바꿀 칸만** dict로 돌려주는 함수입니다. check_request는 logs만, auto_approve는 result와 logs를 바꿉니다. "
             "돌려주지 않은 칸(amount 등)은 그대로 남습니다."),
            ('''def route_by_amount(state: WithdrawState):
    return "auto" if state["amount"] < 1_000_000 else "manual"''',
             "라우팅 함수입니다. State를 읽고 **경로 이름(문자열)**만 돌려줍니다. 100만 원 미만이면 \"auto\", 이상이면 \"manual\"입니다."),
            ('''builder = StateGraph(WithdrawState)
builder.add_node("check_request", check_request)
builder.add_node("auto_approve", auto_approve)
builder.add_node("manual_review", manual_review)
builder.add_edge(START, "check_request")
builder.add_conditional_edges("check_request", route_by_amount,
                              {"auto": "auto_approve", "manual": "manual_review"})
builder.add_edge("auto_approve", END)
builder.add_edge("manual_review", END)
app = builder.compile()''',
             "그래프를 조립합니다. `add_node`로 담당자를 등록하고, `add_edge`로 고정된 순서를 잇습니다. "
             "`add_conditional_edges`는 check_request 다음에 route_by_amount를 불러, 돌아온 이름을 `{\"auto\": ..., \"manual\": ...}` 표(path_map)로 실제 노드에 연결합니다. "
             "마지막에 `compile()`로 실행 가능한 앱을 만듭니다."),
            ('''print(app.invoke({"amount": 2_000_000, "result": "", "logs": []}))
# {'amount': 2000000, 'result': '관리자 확인 필요',
#  'logs': ['요청 확인: 2,000,000원', '관리자 확인']}''',
             "초기 State를 넣어 실행합니다. 200만 원이라 manual_review로 갔고, logs에는 두 노드의 기록이 차례로 쌓였습니다."),
        ],
        "pitfalls": [
            "노드가 State 전체를 반환하거나 None을 반환하는 실수 — 바꿀 칸만 dict로.",
            "logs 같은 리스트 칸에 Reducer를 안 붙이면 마지막 노드 값만 남습니다.",
            "path_map에 없는 노드 이름을 쓰면 compile()에서 오류가 납니다.",
        ],
    },
    "W2-02": {
        "hook": "무엇을 State에 담을지 정하고, 규칙 또는 LLM으로 갈림길을 만듭니다.",
        "keywords": ["State 설계", "커스텀 Reducer", "rule 라우터", "LLM 라우터", "Literal"],
        "intro": "그래프를 코드로 옮기기 전에 두 가지를 먼저 설계합니다. 첫째, **State에 어떤 칸을 둘지** — 노드 사이에 공유해야 하는 값만 넣습니다. "
                 "둘째, **갈림길을 무엇으로 판단할지** — 키워드·금액처럼 명확하면 규칙(if)으로, 표현이 다양한 문의면 LLM 라우터로 정합니다.",
        "points": [
            "State에 넣는 값: 다른 노드가 읽는 값, 최종 출력, 라우팅 판단에 쓰는 값. 한 노드 안에서만 쓰는 임시 값은 넣지 않습니다.",
            "State 스키마는 TypedDict(기본, 가장 가벼움), dataclass(기본값), Pydantic(입력 검증) 중에서 고릅니다.",
            "커스텀 Reducer로 dict 병합·최댓값·중복 제거 같은 나만의 합치기 규칙을 만들 수 있습니다.",
            "설계 순서: 요구사항 나열 → 기능 노드로 분해 → 그래프 배치.",
            "rule 라우터는 키워드·금액처럼 명확한 분기에, LLM 라우터(`with_structured_output` + `Literal`)는 표현이 다양한 문의에 씁니다. 실무는 둘을 섞습니다.",
        ],
        "terms": [
            ["State 설계 기준", "다른 노드가 읽나? 출력인가? 분기에 쓰나?"],
            ["커스텀 Reducer", "Annotated[타입, 내 함수]로 합치기 규칙 지정"],
            ["rule 라우터", "if/키워드로 경로 선택 — 빠르고 무료"],
            ["LLM 라우터", "구조화 출력으로 경로 선택 — 자연어 이해"],
        ],
        "steps": [
            ('''class InquiryState(TypedDict):
    text: str          # 입력: 고객 문의
    category: str      # 분기 판단에 쓰는 값
    answer: str        # 최종 출력''',
             "State 칸은 세 종류만 둡니다. 입력(text), 분기 판단에 쓰는 값(category), 최종 출력(answer)입니다. "
             "한 노드 안에서만 잠깐 쓰는 값은 칸으로 만들지 않습니다."),
            ('''from typing import Literal
from pydantic import BaseModel, Field

class RouteDecision(BaseModel):
    category: Literal["loan", "deposit", "card", "general"] = Field(description="문의 유형")
    reason: str = Field(description="분류 근거")

router_llm = model.with_structured_output(RouteDecision)''',
             "LLM 라우터를 준비합니다. 1주차 04의 Structured Output 그대로입니다. `Literal`로 갈 수 있는 경로를 4개로 제한해 "
             "LLM이 엉뚱한 이름을 내지 못하게 합니다."),
            ('''def rule_or_llm_classify(state: InquiryState):
    text = state["text"]
    if "대출" in text or "한도" in text:          # 명확하면 규칙으로
        return {"category": "loan"}
    decision = router_llm.invoke(text)             # 애매하면 LLM으로
    return {"category": decision.category}''',
             "규칙과 LLM을 섞은 분류 노드입니다. '대출'·'한도'처럼 확실한 단어가 있으면 LLM을 부르지 않고 바로 정하고(빠르고 비용 0), "
             "애매한 문의만 LLM에게 맡깁니다. 결과는 category 칸에 씁니다."),
            ('''builder.add_conditional_edges("classify", lambda s: s["category"],
    {"loan": "loan_desk", "deposit": "deposit_desk", "card": "card_desk", "general": "general_desk"})''',
             "분기는 State의 category 값을 그대로 경로 이름으로 씁니다. path_map의 key가 Literal 선택지와 정확히 같아야 합니다."),
        ],
        "pitfalls": [
            "모든 중간값을 State에 넣으면 그래프가 복잡해집니다.",
            "LLM 라우터의 Literal 값과 path_map 키가 다르면 분기가 깨집니다.",
            "라우팅 함수를 그래프에 넣기 전에 직접 호출해 테스트하지 않으면 오류 위치를 찾기 어렵습니다.",
        ],
    },
    "W2-03": {
        "hook": "create_agent는 model ↔ tools 루프 그래프입니다. 규칙과 Agent를 섞어 씁니다.",
        "keywords": ["ToolNode", "tools_condition", "create_agent", "V1 rule", "V2 Agent", "V3 혼합"],
        "intro": "1주차에 쓴 `create_agent`를 열어 보면 그 자체가 LangGraph 그래프입니다. 안에 **model 노드**와 **tools 노드**가 있고, "
                 "Tool 호출이 남아 있는 동안 둘 사이를 오갑니다. 그래서 Agent를 다른 그래프의 노드 하나로 넣을 수 있고, "
                 "명확한 문의는 규칙으로 바로 처리하고 애매한 문의만 Agent에게 보내는 혼합형(V3)을 만들 수 있습니다.",
        "points": [
            "Tool의 3요소: 이름·설명·인자 스키마. 설명이 LLM의 선택 근거입니다.",
            "`ToolNode`는 AIMessage의 tool_calls를 실제로 실행해 ToolMessage로 돌려주는 노드입니다.",
            "`tools_condition`은 마지막 메시지에 tool_calls가 있으면 \"tools\", 없으면 END를 반환합니다.",
            "`create_agent`는 이 둘을 이미 조립한 그래프입니다(내부 노드 model과 tools). 그래서 그래프의 노드로 그대로 넣을 수 있습니다.",
            "V1 규칙(빠름) · V2 Agent(유연) · V3 혼합 — 명확한 문의는 규칙으로, 애매한 문의만 Agent로 보내는 V3가 실무 권장입니다.",
        ],
        "terms": [
            ["ToolNode", "tool_calls → Tool 실행 → ToolMessage"],
            ["tools_condition", "Tool 호출이 남았나? → tools / END"],
            ["create_agent", "model ↔ tools 루프가 조립된 완성품"],
            ["V3 패턴", "rule_triage → (명확) 즉시 처리 / (애매) agent"],
        ],
        "steps": [
            ('''from langgraph.graph.message import add_messages

class CustomerState(TypedDict):
    inquiry: str
    fast_track: bool
    fast_answer: str
    messages: Annotated[list, add_messages]   # Agent 노드용''',
             "Agent를 노드로 넣으려면 State에 `messages` 칸이 있어야 합니다. Agent는 이 칸으로 대화를 주고받고, "
             "`add_messages` Reducer가 새 메시지를 목록 뒤에 이어 붙입니다."),
            ('''def rule_triage(state: CustomerState):
    if "환율" in state["inquiry"] and "달러" in state["inquiry"]:
        return {"fast_track": True, "fast_answer": get_exchange_rate.invoke({"currency": "USD"})}
    return {"fast_track": False, "messages": [HumanMessage(content=state["inquiry"])]}''',
             "규칙으로 먼저 걸러 내는 노드입니다. '달러 환율'처럼 명확한 문의는 Tool을 직접 불러 바로 답을 만들고, "
             "그 밖의 문의는 Agent가 읽을 수 있게 messages 칸에 질문을 넣어 둡니다."),
            ('''b = StateGraph(CustomerState)
b.add_node("rule_triage", rule_triage)
b.add_node("fast_done", lambda s: {"messages": [AIMessage(content=s["fast_answer"])]})
b.add_node("agent", customer_agent)          # create_agent 결과를 노드로 그대로''',
             "`customer_agent`는 1주차처럼 `create_agent(...)`로 만든 Agent입니다. 그래프이므로 `add_node`에 그대로 넣을 수 있습니다."),
            ('''b.add_edge(START, "rule_triage")
b.add_conditional_edges("rule_triage", lambda s: "done" if s["fast_track"] else "llm",
                        {"done": "fast_done", "llm": "agent"})
b.add_edge("fast_done", END)
b.add_edge("agent", END)''',
             "fast_track이 True면 fast_done으로 바로 끝나고, False면 agent로 갑니다. agent 노드 안에서는 model ↔ tools 루프가 돌아 Tool을 골라 씁니다."),
        ],
        "pitfalls": [
            "Agent를 노드로 넣으려면 State에 `messages: Annotated[list, add_messages]` 칸이 있어야 합니다.",
            "모든 요청을 Agent로 보내면 비용과 지연이 커집니다.",
            "V1 규칙은 표현이 조금만 달라져도 놓칩니다.",
        ],
    },
    "W2-04": {
        "hook": "순서대로(Chaining), 동시에(Parallelization), 골라서(Routing).",
        "keywords": ["Prompt Chaining", "Parallelization", "fan-out/fan-in", "Routing", "operator.add"],
        "intro": "대부분의 LLM 업무 흐름은 세 가지 기본 모양의 조합입니다. 단계를 **순서대로** 잇는 Chaining, "
                 "서로 상관없는 일을 **동시에** 하고 모으는 Parallelization, 입력을 보고 갈 길을 **고르는** Routing입니다. "
                 "그림의 세 모양을 기억해 두면 어떤 요구사항이든 이 모양들로 나눠 설계할 수 있습니다.",
        "points": [
            "Prompt Chaining: 큰 작업을 분석 → 초안 → 다듬기처럼 단계로 나눠 순서대로 처리합니다. 단계마다 결과를 확인하기 쉽습니다.",
            "Parallelization: 서로 독립적인 작업을 동시에 실행합니다(fan-out). 결과는 한 노드에서 모읍니다(fan-in).",
            "병렬 노드들이 같은 칸에 쓰면 Reducer(`operator.add`)가 필요합니다.",
            "Routing: 입력의 성격(유형·복잡도·긴급도)을 보고 실행할 경로 자체를 고릅니다. 간단한 질문은 작은 모델로 보내 비용을 줄입니다.",
            "실무 시스템은 세 패턴을 한 그래프 안에서 조합합니다.",
        ],
        "terms": [
            ["Chaining", "A → B → C 순차 단계"],
            ["fan-out", "한 노드에서 여러 노드로 동시에"],
            ["fan-in", "여러 노드 결과를 한 노드로 모으기"],
            ["Routing", "입력에 따라 경로·모델 선택"],
        ],
        "steps": [
            ('''class AnalysisState(TypedDict):
    product: str
    reviews: Annotated[list, operator.add]   # 병렬 결과 모으기
    report: str''',
             "병렬 노드 셋이 모두 `reviews` 칸에 씁니다. 동시에 같은 칸에 쓰므로 `operator.add`로 '이어 붙이기' 규칙을 정해 둡니다."),
            ('''def risk_check(state):      return {"reviews": [f"위험: {model.invoke(...).content}"]}
def return_check(state):    return {"reviews": [f"수익률: {model.invoke(...).content}"]}
def liquidity_check(state): return {"reviews": [f"유동성: {model.invoke(...).content}"]}''',
             "세 관점의 분석 노드입니다. 서로의 결과를 읽지 않으므로 동시에 돌려도 됩니다. 각자 리스트 한 칸짜리를 돌려줍니다."),
            ('''builder.add_edge(START, "distribute")
for n in ["risk_check", "return_check", "liquidity_check"]:
    builder.add_edge("distribute", n)                  # fan-out''',
             "distribute 한 노드에서 세 노드로 엣지를 각각 그으면 세 노드가 **동시에** 실행됩니다(fan-out)."),
            ('''builder.add_edge(["risk_check", "return_check", "liquidity_check"], "aggregate")  # fan-in
builder.add_edge("aggregate", END)''',
             "시작 노드를 목록으로 주면 '셋이 모두 끝난 뒤' aggregate가 실행됩니다(fan-in). aggregate는 reviews에 모인 세 결과로 보고서를 씁니다."),
        ],
        "pitfalls": [
            "서로 의존하는 작업을 병렬로 두면 앞 결과를 읽지 못합니다.",
            "병렬 노드가 같은 칸에 쓰는데 Reducer가 없으면 오류가 나거나 값이 사라집니다.",
            "한 노드에 모든 일을 몰아 넣으면 품질 관리와 테스트가 어렵습니다.",
        ],
    },
    "W2-05": {
        "hook": "만들고(Generator) → 채점하고(Evaluator) → 미달이면 피드백 받아 다시.",
        "keywords": ["Generator", "Evaluator", "passed/feedback", "루프", "recursion_limit", "GraphRecursionError"],
        "intro": "광고 문구 심의처럼 기준이 까다로운 글은 LLM이 한 번에 통과하기 어렵습니다. 그래서 **만드는 노드(Generator)**와 "
                 "**채점하는 노드(Evaluator)**를 두고, 미달이면 피드백을 붙여 다시 만들게 하는 **루프**를 그립니다. "
                 "루프가 끝없이 돌지 않도록 최대 횟수와 recursion_limit을 함께 둡니다.",
        "points": [
            "LLM이 한 번에 기준을 만족하지 못할 때, 평가 결과를 보고 다시 만들게 하는 루프입니다.",
            "Evaluator는 `with_structured_output`으로 `passed`(통과 여부)와 `feedback`(고칠 점)을 구조화해 냅니다.",
            "Generator는 `draft`가 비어 있으면 처음 생성, 있으면 피드백을 반영해 수정합니다.",
            "라우팅 함수는 LLM을 부르지 않고 State의 passed(와 반복 횟수)만 보고 done/retry를 정합니다.",
            "`recursion_limit`은 반복 횟수가 아니라 노드 실행 횟수 상한입니다. 넘으면 `GraphRecursionError` — 마지막 초안으로 마무리합니다.",
        ],
        "terms": [
            ["Generator", "초안 생성·피드백 반영 수정"],
            ["Evaluator", "기준으로 채점 → passed, feedback"],
            ["recursion_limit", "노드 실행 횟수 상한 (한 바퀴 노드 수 × 회차)"],
            ["GraphRecursionError", "상한을 넘었을 때 나는 오류"],
        ],
        "steps": [
            ('''class EvaluationResult(BaseModel):
    passed: bool = Field(description="기준을 모두 지키면 True")
    feedback: str = Field(description="미통과 시 구체적인 개선 요청")

evaluator_llm = model.with_structured_output(EvaluationResult)''',
             "채점 결과의 모양입니다. 통과 여부(`passed`)와 고칠 점(`feedback`) 두 칸으로 받아야 다음 단계에서 코드로 판단할 수 있습니다."),
            ('''def generator(state: AdState):
    if not state["draft"]:
        prompt = f"'{state['product']}' 광고 문구를 2줄로 작성하세요."
    else:
        prompt = f"피드백을 반영해 고치세요.\\n현재: {state['draft']}\\n피드백: {state['feedback']}"
    return {"draft": model.invoke(prompt).content, "iteration": state["iteration"] + 1}''',
             "만드는 노드입니다. 초안이 없으면 새로 쓰고, 있으면 현재 초안과 피드백을 함께 주며 고치게 합니다. 돌 때마다 `iteration`을 1 올립니다."),
            ('''def evaluator(state: AdState):
    r = evaluator_llm.invoke(f"{EVAL_CRITERIA}\\n\\n문구: {state['draft']}")
    return {"passed": r.passed, "feedback": r.feedback}''',
             "채점하는 노드입니다. 심의 기준(EVAL_CRITERIA)과 초안을 주고, 결과 두 칸을 State에 씁니다."),
            ('''def route(state: AdState):
    return "done" if state["passed"] or state["iteration"] >= 3 else "retry"

builder.add_conditional_edges("evaluator", route, {"done": END, "retry": "generator"})''',
             "루프를 끝낼지 정하는 라우팅 함수입니다. LLM을 부르지 않고 State만 봅니다. 통과했거나 3번 시도했으면 끝(END), 아니면 generator로 **되돌아갑니다**."),
            ('''result = app.invoke(initial, {"recursion_limit": 10})''',
             "`recursion_limit`은 노드 실행 횟수의 상한입니다. 한 바퀴에 노드가 2개이므로 10이면 약 5바퀴입니다. 넘으면 `GraphRecursionError`가 납니다."),
        ],
        "pitfalls": [
            "종료 조건이 없으면 루프가 끝나지 않습니다 — passed 외에 최대 횟수도 두세요.",
            "recursion_limit을 반복 횟수로 착각하면 너무 일찍 멈춥니다 (2노드 루프에서 8 = 4회).",
            "평가 기준이 모호하면 계속 미통과가 나옵니다. 기준을 구체적으로 적으세요.",
        ],
    },
    "W2-06": {
        "hook": "계획자가 할 일 목록을 만들고, Send로 그 수만큼 작업자를 동시에 띄웁니다.",
        "keywords": ["Orchestrator", "Worker", "Send", "Synthesizer", "operator.add", "WorkerState"],
        "intro": "04의 Parallelization은 병렬로 돌 노드 수가 코드에 정해져 있었습니다. 하지만 '보고서 섹션 수'처럼 "
                 "**입력마다 할 일의 수가 달라지는** 경우가 있습니다. 이때 계획자(Orchestrator)가 할 일 목록을 만들고, "
                 "`Send`로 목록 길이만큼 작업자(Worker)를 실행 중에 띄운 뒤, 편집자(Synthesizer)가 결과를 하나로 묶습니다.",
        "points": [
            "Orchestrator가 입력을 보고 작업 목록(Plan)을 구조화 출력으로 만듭니다. 작업 수는 입력마다 달라집니다.",
            "`Send(\"worker\", {...})` 목록을 반환하면 Worker가 작업 수만큼 동시에 실행됩니다. add_edge는 고정 연결, Send는 실행 중 동적 분배입니다.",
            "Worker는 자기 작업 하나만 담은 WorkerState로 일합니다.",
            "Worker 결과를 모으는 칸에는 반드시 `Annotated[list, operator.add]`를 붙입니다.",
            "Synthesizer는 결과를 단순히 이어 붙이지 않고 하나의 보고서로 편집합니다.",
        ],
        "terms": [
            ["Orchestrator", "작업 계획 수립 (몇 개, 무엇을)"],
            ["Send(노드, state)", "Worker를 동적으로 하나씩 띄움"],
            ["WorkerState", "Worker 한 명의 작업 공간"],
            ["Synthesizer", "결과를 편집해 최종본 작성"],
        ],
        "steps": [
            ('''from langgraph.types import Send

class Plan(BaseModel):
    sections: list[str] = Field(description="보고서 섹션 제목 목록 (주제에 따라 2~6개)")''',
             "계획의 모양입니다. 섹션 제목 목록이며, 몇 개가 될지는 LLM이 주제를 보고 정합니다."),
            ('''class ReportState(TypedDict):
    topic: str
    plan: Plan
    results: Annotated[list, operator.add]    # Worker 결과 모으기 (필수)
    final_report: str

class WorkerState(TypedDict):
    section: str''',
             "State가 두 개입니다. 전체 흐름용 ReportState와, Worker 한 명이 받는 작은 WorkerState(자기 섹션 제목 하나)입니다. "
             "여러 Worker가 동시에 results에 쓰므로 `operator.add`가 꼭 필요합니다."),
            ('''def orchestrator(state: ReportState):
    return {"plan": model.with_structured_output(Plan).invoke(f"주제: {state['topic']}")}

def assign_workers(state: ReportState):
    return [Send("worker", {"section": s}) for s in state["plan"].sections]''',
             "orchestrator가 계획을 세우고, assign_workers가 섹션마다 `Send(\"worker\", {...})`를 하나씩 만들어 목록으로 돌려줍니다. "
             "섹션이 4개면 Worker 4명이 동시에 실행됩니다."),
            ('''def worker(state: WorkerState):
    return {"results": [f"## {state['section']}\\n{model.invoke(state['section']).content}"]}

builder.add_conditional_edges("orchestrator", assign_workers, ["worker"])
builder.add_edge("worker", "synthesizer")''',
             "Worker는 자기 섹션 하나만 써서 results에 한 칸을 보탭니다. 조건부 엣지에 Send 목록을 돌려주는 함수를 연결하고, "
             "Worker가 모두 끝나면 synthesizer가 모인 결과로 최종 보고서를 편집합니다."),
        ],
        "pitfalls": [
            "작업 수를 코드에 고정하면 Send의 장점이 사라집니다 — Orchestrator에게 맡기세요.",
            "결과 칸에 operator.add가 없으면 마지막 Worker 결과만 남습니다.",
            "Synthesizer 프롬프트가 약하면 섹션을 그냥 붙여 놓은 보고서가 됩니다.",
        ],
    },
    "W2-07": {
        "hook": "같은 대화를 이어가는 기억(Checkpointer)과 고객을 기억하는 기억(Store).",
        "keywords": ["InMemorySaver", "thread_id", "InMemoryStore", "namespace", "BaseStore"],
        "intro": "그래프의 기억은 두 종류입니다. **Checkpointer**는 한 대화방(thread_id) 안에서 State를 자동 저장해 "
                 "'방금 말한 상품'처럼 이어지는 대화를 가능하게 합니다. **Store**는 대화방과 상관없이 남는 장기 기억으로, "
                 "고객 등급·선호처럼 다음 상담에서도 써야 할 정보를 직접 저장하고 꺼냅니다.",
        "points": [
            "`compile(checkpointer=InMemorySaver())`를 붙이면 실행할 때마다 State가 저장됩니다.",
            "실행할 때 `config={\"configurable\": {\"thread_id\": \"...\"}}`를 넘깁니다. 같은 thread_id면 이어서, 다르면 새 대화입니다.",
            "Store는 세션을 넘어 남는 기억입니다. `namespace`(폴더) + `key`로 직접 `put`/`get` 합니다.",
            "노드를 `def node(state, *, store: BaseStore)`로 선언하면 LangGraph가 store를 넣어 줍니다. `compile(store=...)`로 연결합니다.",
            "대화가 길어지면 입력 토큰이 늘어납니다 — 저장은 다 하되 모델에는 최근 N개나 요약만 넣습니다.",
        ],
        "terms": [
            ["Checkpointer (InMemorySaver)", "State를 대화 단위로 자동 저장"],
            ["thread_id", "대화방 번호"],
            ["Store (InMemoryStore)", "내가 정한 키로 직접 저장하는 장기 기억"],
            ["namespace", "Store의 폴더 — 예: (\"customers\",)"],
            ["*, store: BaseStore", "노드에서 store를 받는 선언"],
        ],
        "steps": [
            ('''from langgraph.checkpoint.memory import InMemorySaver
from langgraph.store.memory import InMemoryStore
from langgraph.store.base import BaseStore

customer_store = InMemoryStore()
customer_store.put(("customers",), "C-1024", {"name": "김민준", "grade": "VIP"})''',
             "Store를 만들고 고객 정보를 넣어 둡니다. `(\"customers\",)` 폴더 안에 `C-1024`라는 이름으로 저장합니다."),
            ('''def consult(state: ChatState, *, store: BaseStore):
    item = store.get(("customers",), state["customer_id"])
    profile = item.value if item else {}
    system = SystemMessage(content=f"고객 등급: {profile.get('grade', '일반')}에 맞춰 응대하세요.")
    return {"messages": [model.invoke([system] + state["messages"])]}''',
             "노드에서 Store를 쓰려면 인자에 `*, store: BaseStore`를 적습니다. 그러면 LangGraph가 store를 넣어 줍니다. "
             "고객 등급을 꺼내 SystemMessage에 넣어 말투를 맞춥니다."),
            ('''app = builder.compile(checkpointer=InMemorySaver(), store=customer_store)''',
             "compile할 때 두 기억을 연결합니다. checkpointer는 대화 State 자동 저장, store는 노드에 넣어 줄 장기 기억입니다."),
            ('''config = {"configurable": {"thread_id": "session-1"}}
app.invoke({"customer_id": "C-1024", "messages": [("user", "적금 추천해 주세요")]}, config)
app.invoke({"customer_id": "C-1024", "messages": [("user", "방금 말한 상품 금리는요?")]}, config)''',
             "같은 `thread_id`로 두 번 부르면 두 번째 호출은 첫 번째 대화를 이어받습니다. 그래서 '방금 말한 상품'을 알아듣습니다. "
             "thread_id를 바꾸면 대화는 새로 시작하지만 Store의 고객 정보는 그대로 남아 있습니다."),
        ],
        "pitfalls": [
            "checkpointer를 붙였는데 config(thread_id)를 안 넘기면 오류가 납니다.",
            "Store에는 부분 수정이 없습니다 — `{**기존, **변경}`으로 전체를 다시 put 합니다.",
            "고객 정보를 thread에만 두면 다음 상담(새 thread)에서 잊어버립니다.",
        ],
    },
    "W2-08": {
        "hook": "그래프를 멈추고 사람의 결정을 받아 이어 갑니다.",
        "keywords": ["interrupt_before", "interrupt()", "Command(resume)", "Command(goto)", "checkpointer"],
        "intro": "고액 송금처럼 AI가 혼자 끝내면 안 되는 일은 그래프를 **잠시 멈추고** 담당자의 승인을 받은 뒤 이어 가야 합니다. "
                 "LangGraph는 멈춘 지점의 State를 checkpointer에 저장해 두고, 담당자의 답을 `Command(resume=...)`로 받아 "
                 "**멈췄던 바로 그 자리에서** 다시 실행합니다.",
        "points": [
            "정적 interrupt: `compile(interrupt_before=[\"transfer\"])` — 그 노드 앞에서 **항상** 멈춥니다. `invoke(None, config)`로 재개합니다.",
            "동적 interrupt: 노드 안의 `interrupt({...})` — `if` 안에 넣어 **필요할 때만** 멈추고, 담당자 화면에 띄울 정보를 넘깁니다.",
            "`invoke(Command(resume=\"yes\"), config)`로 답을 주면 interrupt()가 그 답을 반환하며 그 자리에서 이어집니다.",
            "`Command(goto=\"노드\", update={...})`로 노드가 다음 목적지를 직접 정합니다. 조건부 엣지를 따로 그리지 않습니다.",
            "멈춘 상태를 저장해야 하므로 checkpointer와 같은 thread_id가 필수입니다.",
        ],
        "terms": [
            ["interrupt_before", "지정 노드 앞에서 항상 멈춤 (정적)"],
            ["interrupt(값)", "조건부로 멈추고 값을 바깥으로 전달 (동적)"],
            ["Command(resume=답)", "멈춘 interrupt에 답을 넣어 재개"],
            ["Command(goto=, update=)", "State 갱신 + 다음 노드 점프"],
            ["__interrupt__", "멈췄을 때 결과에 담기는 키"],
        ],
        "steps": [
            ('''from typing import Literal
from langgraph.types import interrupt, Command
from langgraph.checkpoint.memory import InMemorySaver

def review(state: TransferState) -> Command[Literal["execute", "reject_notice"]]:
    if state["amount"] < 10_000_000:                    # 소액은 멈추지 않음
        return Command(goto="execute", update={"approval": "자동 승인"})''',
             "검토 노드입니다. 1천만 원 미만이면 멈추지 않고 `Command(goto=\"execute\", ...)`로 다음 노드를 직접 정하며 State도 함께 바꿉니다. "
             "`-> Command[Literal[...]]`는 갈 수 있는 노드를 알려 주는 표시로, 그래프 그림에 분기가 보이게 합니다."),
            ('''    decision = interrupt({
        "message": f"{state['amount']:,}원 송금 요청입니다. 승인하시겠습니까?",
        "options": ["yes", "no"],
    })''',
             "고액이면 `interrupt(...)`에서 그래프가 **멈춥니다**. 괄호 안의 내용(메시지·선택지)이 담당자 화면으로 전달됩니다. "
             "나중에 재개되면 `decision`에 담당자의 답이 들어옵니다."),
            ('''    if decision == "yes":
        return Command(goto="execute", update={"approval": "담당자 승인"})
    return Command(goto="reject_notice", update={"approval": "담당자 반려"})''',
             "담당자의 답에 따라 실행(execute) 또는 반려 안내(reject_notice)로 갑니다."),
            ('''app = builder.compile(checkpointer=InMemorySaver())
config = {"configurable": {"thread_id": "transfer-001"}}
result = app.invoke({"amount": 50_000_000}, config)
if "__interrupt__" in result:
    print(result["__interrupt__"][0].value["message"])
    result = app.invoke(Command(resume="yes"), config)''',
             "멈춘 State를 저장하려면 checkpointer가 필수입니다. 첫 실행 결과에 `__interrupt__`가 있으면 멈춘 것이고, 그 안에 담당자에게 보여 줄 메시지가 있습니다. "
             "**같은 thread_id**로 `Command(resume=\"yes\")`를 넘기면 interrupt가 \"yes\"를 돌려주며 이어집니다."),
        ],
        "pitfalls": [
            "checkpointer 없이 interrupt를 쓰면 재개할 수 없습니다.",
            "재개할 때 다른 thread_id를 쓰면 멈춘 그래프를 찾지 못합니다.",
            "Command(goto)를 쓰는 노드는 `-> Command[Literal[...]]` 타입 힌트를 붙여야 그래프 그림에 분기가 보입니다.",
        ],
    },
    "W2-09": {
        "hook": "일을 묶어 부품으로(Subgraph), 감독자가 담당자를 부립니다(Supervisor).",
        "keywords": ["Subgraph", "브릿지 노드", "Supervisor", "RouteResponse", "FINISH"],
        "intro": "그래프가 커지면 두 가지 방법으로 정리합니다. **Subgraph**는 여러 단계를 하나의 그래프로 묶어 다른 그래프의 노드 하나처럼 쓰는 것이고, "
                 "**Supervisor**는 감독자 노드가 '다음엔 누가 일할지'를 정하고 담당자(워커)들이 일을 마치면 감독자에게 돌아오는 구조입니다. "
                 "Subgraph는 워커 '안'을, Supervisor는 워커 '사이'를 정리합니다.",
        "points": [
            "Subgraph: 컴파일한 그래프를 다른 그래프의 노드로 넣습니다. 여러 단계를 하나로 캡슐화하고 재사용합니다.",
            "State를 공유하는 방식이면 부모 State에 자식이 읽고 쓰는 칸이 모두(같은 이름으로) 있어야 합니다.",
            "State가 다르면 브릿지 노드에서 `subgraph.invoke(...)`로 변환해 주고받습니다.",
            "Supervisor: 감독자가 `RouteResponse`(다음 담당자 or FINISH)를 구조화 출력으로 정하고, 워커는 일을 마치면 감독자에게 돌아갑니다.",
            "둘은 층이 다릅니다 — Subgraph는 '워커 안', Supervisor는 '워커 사이'. 각 워커를 Subgraph로 만들고 Supervisor가 부르는 형태를 많이 씁니다.",
        ],
        "terms": [
            ["Subgraph", "컴파일한 그래프를 노드로 등록"],
            ["브릿지 노드", "State가 다른 Subgraph를 변환해 호출"],
            ["Supervisor", "다음 워커를 고르는 감독자 노드"],
            ["RouteResponse", "next: Literal[워커들, \"FINISH\"]"],
        ],
        "steps": [
            ('''class RouteResponse(BaseModel):
    next: Literal["researcher", "writer", "FINISH"]
    reason: str

supervisor_llm = model.with_structured_output(RouteResponse)''',
             "감독자의 결정 모양입니다. 다음에 일할 담당자 이름, 또는 모든 일이 끝났다는 뜻의 `\"FINISH\"` 중 하나를 고릅니다."),
            ('''def supervisor(state: TeamState):
    d = supervisor_llm.invoke([SystemMessage(content=SUPERVISOR_PROMPT)] + state["messages"])
    return {"next": d.next}''',
             "감독자 노드는 지금까지의 대화(messages)를 보고 다음 담당자를 정해 `next` 칸에 씁니다."),
            ('''builder.add_edge(START, "supervisor")
for w in ["researcher", "writer"]:
    builder.add_edge(w, "supervisor")              # 워커는 끝나면 감독자에게 보고
builder.add_conditional_edges("supervisor", lambda s: s["next"],
                              {"researcher": "researcher", "writer": "writer", "FINISH": END})''',
             "핵심은 두 가지 엣지입니다. 워커 → 감독자 엣지로 일을 마친 워커가 **감독자에게 돌아오고**, "
             "감독자의 조건부 엣지가 next 값에 따라 워커로 보내거나 `FINISH`면 END로 끝냅니다."),
            ('''# Subgraph: 컴파일한 그래프를 노드로
kitchen = kitchen_builder.compile()
parent.add_node("kitchen", kitchen)''',
             "Subgraph는 따로 만든 그래프를 `compile()`한 뒤 부모 그래프에 `add_node`로 넣으면 됩니다. "
             "부모 State에 kitchen이 읽고 쓰는 칸이 같은 이름으로 있어야 값이 오갑니다."),
        ],
        "pitfalls": [
            "부모 State에 자식이 쓰는 칸이 없으면 값이 전달되지 않습니다.",
            "워커에서 감독자로 돌아가는 엣지를 빼면 감독자가 다음 판단을 못 합니다.",
            "FINISH를 END에 연결하지 않으면 그래프가 끝나지 않습니다.",
        ],
    },
}
