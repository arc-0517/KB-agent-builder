# 에이전트 빌더 (LangGraph Agent Builder)

만들고 싶은 에이전트의 업무 흐름을 글로 적으면, AI와 대화하면서 설계를 다듬고 **LangGraph 코드**로 만들어 주는 실습용 앱입니다.
1~2주차 실습에서 배운 개념(State, 노드, 조건부 엣지, create_agent, Tool, LLMToolEmulator, interrupt 등)만 씁니다.

- 설계안을 **그래프로 그려** 보여 주고, 노드마다 하는 일·AI가 판단하는 내용·다음 단계로 가는 조건을 설명합니다.
- 사내 시스템 조회는 **LLMToolEmulator**로 흉내 내서, 실제 API 없이도 실행해 볼 수 있습니다.
- 나중에 실제 사내 API로 바꿀 곳을 **줄 번호까지** 알려 줍니다.
- 만든 코드는 `.py` 또는 `.ipynb`(Colab 노트북)로 내려받습니다.
- 1~2주차 개념 15개를 그림과 코드 설명으로 다시 읽고, **AI 튜터**에게 질문할 수 있습니다.

---

## 목차

- [실행 방법 고르기](#실행-방법-고르기)
  - [방법 A. Google Colab으로 하는 법](#방법-a-google-colab으로-하는-법) ← 설치 없이 바로
  - [방법 B. Windows + VS Code에서 하는 법](#방법-b-windows--vs-code에서-하는-법)
1. [처음 설정 (한 번만)](#1-처음-설정-한-번만)
2. [수업 따라하기](#2-수업-따라하기)
3. [만든 코드 쓰기](#3-만든-코드-쓰기)
4. [수업 개념 읽기와 AI 튜터](#4-수업-개념-읽기와-ai-튜터)
5. [문제 해결](#5-문제-해결)
6. [알아 두기](#6-알아-두기)

---

## 실행 방법 고르기

두 방법 중 하나를 고릅니다. 앱 화면과 기능은 똑같습니다.

| | 방법 A. Google Colab | 방법 B. Windows + VS Code |
|---|---|---|
| 내 컴퓨터에 설치 | **없음** (브라우저와 Google 계정만) | VS Code, Python, Git |
| 준비 시간 | 2~3분 | 처음 15~20분 (다음부터 몇 초) |
| 앱이 돌아가는 곳 | Google Colab 서버 | 내 컴퓨터 |
| 앱 화면 | 내 브라우저의 새 탭 | 내 브라우저의 새 탭 |
| 만든 프로젝트 보관 | Colab 런타임이 끝나면 **사라짐** (코드는 내려받아 보관) | 내 컴퓨터에 계속 남음 |
| 이럴 때 | 수업 시간에 바로 시작할 때, 회사 PC에 설치가 막혀 있을 때 | 집이나 내 PC에서 계속 쓰고 싶을 때 |

두 방법 모두 **API Key 하나**(OpenAI 또는 Anthropic, 1~2주차 수업에서 쓰던 키)가 필요합니다. 브라우저는 Chrome을 권장합니다.

---

## 방법 A. Google Colab으로 하는 법

내 컴퓨터에 아무것도 설치하지 않습니다. Colab에서 앱을 켜고, 내 브라우저의 **새 탭**에서 앱 화면을 엽니다.

### A-1. 시작 노트북 열기

1. Chrome에서 Google 계정으로 로그인되어 있는지 확인합니다.
2. 아래 버튼을 누릅니다. Colab에 시작 노트북(`colab_start.ipynb`)이 열립니다.

   [![Open In Colab](https://colab.research.google.com/assets/colab-badge.svg)](https://colab.research.google.com/github/arc-0517/KB-agent-builder/blob/main/colab_start.ipynb)

   버튼이 안 되면 이 주소를 주소창에 붙여 넣습니다.
   `https://colab.research.google.com/github/arc-0517/KB-agent-builder/blob/main/colab_start.ipynb`

### A-2. 셀을 위에서부터 실행하기

각 코드 셀 왼쪽의 **▶** 버튼을 누르거나, 셀을 클릭하고 `Shift + Enter`를 누릅니다.

| 셀 | 하는 일 | 걸리는 시간 |
|---|---|---|
| **1단계. 내려받고 설치하기** | GitHub에서 앱을 받고 필요한 패키지를 설치합니다. | 1~3분 |
| **2단계. (선택) API Key 불러오기** | Colab 보안 비밀에 등록한 키를 앱에 넘깁니다. 건너뛰어도 됩니다. | 몇 초 |
| **3단계. 앱 켜고 열기** | 앱을 켜고 **「에이전트 빌더 열기」** 링크를 보여 줍니다. | 몇 초 |

- 처음 실행하면 "경고: 이 노트북은 Google에서 작성하지 않았습니다"가 뜹니다. **무시하고 계속**을 누릅니다.
- 1단계에서 빨간 글씨로 `pip's dependency resolver ...` 같은 경고가 나와도, 마지막에 `설치 완료`가 나오면 괜찮습니다.
- 2단계를 쓰려면 먼저 왼쪽 **열쇠 아이콘(보안 비밀)** → **새 보안 비밀 추가** → 이름 `OPENAI_API_KEY`(Claude면 `ANTHROPIC_API_KEY`), 값에 키를 넣고 **노트북 액세스**를 켭니다. 2단계를 건너뛰었다면 앱을 연 뒤 설정 창에 키를 붙여 넣으면 됩니다.

### A-3. 앱 열기

3단계 셀 아래에 나온 **「에이전트 빌더 열기」** 를 누르면 새 탭에 앱이 열립니다. 그다음은 [1. 처음 설정](#1-처음-설정-한-번만)으로 갑니다.

### A-4. Colab에서 꼭 알아 둘 것

- **Colab 탭을 닫지 마세요.** 앱은 Colab 안에서 돌아갑니다. Colab 탭을 닫거나 오래(약 90분) 아무것도 안 하면 런타임이 끊기고 앱도 꺼집니다.
- **런타임이 끊기면 설정과 프로젝트가 사라집니다.** 만든 코드는 앱의 **코드** 탭에서 `.py`/`.ipynb`로 내려받아 두세요. 다시 하려면 1단계부터 다시 실행합니다.
- 앱 주소는 **지금 Colab에 로그인한 Google 계정의 브라우저에서만** 열립니다. 다른 사람에게 주소를 보내도 열리지 않습니다.
- 앱을 끄려면 노트북 맨 아래 **앱 끄기** 셀을 실행하거나 **런타임 → 런타임 연결 해제 및 삭제**를 누릅니다.

<details>
<summary>시작 노트북 없이 새 Colab 노트북에 직접 붙여 넣어 하는 법</summary>

새 노트북(https://colab.research.google.com → **새 노트북**)을 만들고, 아래 두 셀을 차례로 붙여 넣어 실행합니다.

**셀 1 — 내려받고 설치하기**
```python
import os
APP_DIR = "/content/KB-agent-builder"
if os.path.exists(APP_DIR):
    !git -C {APP_DIR} pull -q
else:
    !git clone -q https://github.com/arc-0517/KB-agent-builder.git {APP_DIR}
!pip install -q -r {APP_DIR}/requirements.txt
```

**셀 2 — 앱 켜고 링크 만들기**
```python
import socket, subprocess, sys, time
from IPython.display import HTML, display
from google.colab.output import eval_js

PORT = 8765
subprocess.run(["pkill", "-f", "uvicorn app.main:app"], check=False)
server = subprocess.Popen(
    [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(PORT)],
    cwd=APP_DIR, stdout=open("/content/agent_builder.log", "w"), stderr=subprocess.STDOUT)
for _ in range(120):
    try:
        socket.create_connection(("127.0.0.1", PORT), timeout=0.5).close(); break
    except OSError:
        time.sleep(0.5)
url = eval_js(f"google.colab.kernel.proxyPort({PORT})")
display(HTML(f'<a href="{url}" target="_blank">에이전트 빌더 열기</a>'))
```
</details>

---

## 방법 B. Windows + VS Code에서 하는 법

**Windows 10/11 + VS Code 터미널** 기준입니다. 설치부터 실행까지 모두 VS Code 터미널에 명령어를 붙여 넣어 진행합니다.

### B-1. VS Code 설치하고 터미널 열기

1. https://code.visualstudio.com 에서 **Download for Windows**를 눌러 설치합니다. 설치 중 나오는 체크 항목은 기본값 그대로 두고 **다음**을 누르면 됩니다.
2. VS Code를 엽니다.
3. 키보드에서 **`Ctrl` + `` ` ``** 를 누릅니다. (`` ` `` 는 키보드 왼쪽 위, `Esc` 아래 `1` 왼쪽에 있는 키입니다.)
   메뉴에서 열려면 **보기(View) → 터미널(Terminal)** 을 누릅니다.
4. 화면 아래에 터미널이 열립니다. 맨 앞 글자로 어떤 터미널인지 알 수 있습니다.

   | 보이는 모양 | 터미널 종류 |
   |---|---|
   | `PS C:\Users\사용자이름>` | PowerShell (VS Code 기본값) |
   | `C:\Users\사용자이름>` | cmd (명령 프롬프트) |

   **어느 쪽이어도 괜찮습니다.** 아래 명령어는 두 터미널에서 똑같이 동작합니다.

> 명령어 입력 방법: 회색 상자의 명령어를 복사해 터미널에 붙여 넣고(`Ctrl+V` 또는 마우스 오른쪽 클릭) `Enter`를 누릅니다. 상자에 여러 줄이 있으면 **한 줄씩** 붙여 넣고 실행합니다.

### B-2. Python 설치 확인

```
python --version
```

| 결과 | 다음 할 일 |
|---|---|
| `Python 3.10` 이상 (예: `Python 3.12.8`) | 이미 설치되어 있습니다. **B-4**로 갑니다. |
| `Python 3.9` 이하 | B-3에서 새 버전을 설치합니다. |
| 아무것도 안 나옴, 오류, 또는 Microsoft Store가 열림 | Python이 없습니다. B-3에서 설치합니다. (Store가 열렸으면 닫습니다.) |

### B-3. Python 설치 (터미널에서)

Windows에 들어 있는 설치 도구(`winget`)로 설치합니다. 아래 명령어는 **한 줄**입니다. 통째로 복사해 붙여 넣으세요.

```
winget install -e --id Python.Python.3.12 --source winget --accept-source-agreements --accept-package-agreements --override "/passive InstallAllUsers=0 PrependPath=1 Include_launcher=0"
```

- 작은 설치 진행 창이 잠깐 떴다가 사라집니다. 터미널에 `설치 성공` 또는 `Successfully installed`가 나오면 끝입니다.
- `PrependPath=1`이 "Add python.exe to PATH"를 체크한 것과 같습니다. 그래서 `python` 명령으로 바로 쓸 수 있습니다.

> `winget`을 찾을 수 없다는 오류가 나면 [문제 해결](#5-문제-해결)의 Windows 표 첫 줄을 보세요.

### B-4. Git 설치 (터미널에서)

```
git --version
```

`git version 2.xx...`가 나오면 이미 있으니 **B-5**로 갑니다. 오류가 나면 설치합니다.

```
winget install -e --id Git.Git --source winget --accept-source-agreements --accept-package-agreements
```

- "이 앱이 디바이스를 변경하도록 허용하시겠어요?" 창이 뜨면 **예**를 누릅니다.
- 회사 PC라 관리자 권한이 없어서 설치가 안 되면 Git 없이도 됩니다. B-6의 **② ZIP으로 받기**를 쓰세요.

### B-5. VS Code 다시 열기 (꼭 하세요)

새로 설치한 Python·Git은 **VS Code를 완전히 껐다가 다시 열어야** 터미널에서 인식됩니다.

1. VS Code 창을 모두 닫습니다. (열린 창이 여러 개면 전부 닫습니다.)
2. VS Code를 다시 열고 `Ctrl` + `` ` `` 로 터미널을 엽니다.
3. 확인합니다.

```
python --version
git --version
```

`Python 3.12.x`와 `git version 2.xx`가 나오면 준비가 끝났습니다. 여전히 안 나오면 컴퓨터를 한 번 재시작하고 다시 확인합니다.

### B-6. 내려받기

수업 폴더는 `C:\kb-class`로 만듭니다. 한글이나 OneDrive가 들어간 경로에서는 설치 오류가 날 수 있어서 짧은 영어 경로를 씁니다. 아래를 **한 줄씩** 실행합니다.

```
mkdir C:\kb-class
cd C:\kb-class
```

> `mkdir`에서 "이미 있습니다" 오류가 나면 폴더가 있다는 뜻이니 무시하고 다음 줄로 갑니다.
>
> cmd에서 터미널 위치가 `D:\...`처럼 C 드라이브가 아니면 `cd C:\kb-class`가 이동하지 않습니다. 이때는 `C:`를 먼저 입력하고 `Enter`를 누른 뒤 다시 `cd C:\kb-class`를 입력합니다.

**① Git으로 받기 (권장)**

```
git clone https://github.com/arc-0517/KB-agent-builder.git
cd KB-agent-builder
```

나중에 강사가 새 버전을 올렸다고 하면, 이 폴더에서 `git pull` 한 줄이면 됩니다. (내 설정과 프로젝트는 `data/` 폴더에 있어서 지워지지 않습니다.)

**② ZIP으로 받기 (Git이 없을 때)**

```
curl.exe -L -o KB-agent-builder.zip https://github.com/arc-0517/KB-agent-builder/archive/refs/heads/main.zip
tar -xf KB-agent-builder.zip
cd KB-agent-builder-main
```

> PowerShell에서는 `curl` 대신 꼭 **`curl.exe`** 라고 써야 합니다. (위 명령어 그대로 쓰면 됩니다.)

**확인:** 아래를 입력했을 때 `run.py`, `README.md`, `app`, `web` 등이 보이면 성공입니다.

```
dir
```

### B-7. 실행하기

B-6에서 이동한 폴더(`C:\kb-class\KB-agent-builder`, ZIP으로 받았다면 `C:\kb-class\KB-agent-builder-main`)에서 실행합니다.

```
python run.py
```

- **처음 실행할 때만** 필요한 패키지를 설치하느라 3~5분쯤 걸립니다. 터미널에 설치 과정이 지나갑니다. 끝날 때까지 기다립니다.
- 준비가 끝나면 브라우저가 자동으로 열립니다. 안 열리면 터미널에 나온 주소(보통 `http://127.0.0.1:8765`)를 `Ctrl`을 누른 채 클릭하거나, 브라우저 주소창에 직접 입력합니다.
- 앱을 쓰는 동안에는 **터미널에서 앱이 계속 돌아가고 있어야** 합니다. 이 터미널에는 다른 명령어를 입력하지 마세요.
- **끄는 법:** 터미널을 클릭하고 `Ctrl` + `C`를 누릅니다.

그다음은 [1. 처음 설정](#1-처음-설정-한-번만)으로 갑니다.

**다음에 다시 실행할 때**

1. VS Code를 열고 **파일(File) → 폴더 열기(Open Folder)** 에서 `C:\kb-class\KB-agent-builder`를 엽니다.
   - "이 폴더의 작성자를 신뢰하십니까?" 창이 뜨면 **예, 작성자를 신뢰합니다**를 누릅니다.
2. `Ctrl` + `` ` `` 로 터미널을 엽니다. 폴더를 열어 두었으므로 터미널이 이미 그 폴더에 있습니다.
3. `python run.py`를 입력합니다. 두 번째부터는 몇 초 만에 열립니다.

> 폴더를 열지 않았다면 터미널에서 `cd C:\kb-class\KB-agent-builder`로 먼저 이동합니다.

<details>
<summary>Mac을 쓰는 경우</summary>

1. https://www.python.org/downloads/ 에서 macOS용 Python을 설치하고, 설치 후 열리는 폴더에서 `Install Certificates.command`를 더블클릭합니다.
2. VS Code 터미널에서 아래를 차례로 실행합니다.
   ```
   mkdir -p ~/kb-class && cd ~/kb-class
   git clone https://github.com/arc-0517/KB-agent-builder.git
   cd KB-agent-builder
   python3 run.py
   ```
</details>

---

## 1. 처음 설정 (한 번만)

앱을 처음 열면 설정 창이 뜹니다. 나중에 바꾸려면 왼쪽 아래 **설정**을 누릅니다.

1. **AI 제공사**: OpenAI (GPT) 또는 Anthropic (Claude)를 고릅니다.
2. **API Key**: 키를 붙여 넣고 **연결 확인**을 누릅니다. "연결되었습니다"가 나오면 됩니다.
   - Colab 2단계에서 보안 비밀로 키를 불러왔다면 "환경 변수의 키를 쓰는 중"이라고 나옵니다. 붙여 넣지 않아도 됩니다.
3. **대화 모델**: 앱과 설계를 이야기하고 코드를 쓰는 모델입니다. `(추천)` 표시된 것을 고르면 됩니다.
4. **에이전트 코드 모델**: 만든 에이전트가 실행될 때 쓰는 모델입니다. 실습에는 작은 모델(`gpt-4o-mini`, `claude-haiku-...`)이면 충분합니다.
5. **저장**을 누릅니다.

> API Key가 없어도 홈 화면 아래 **예시 프로젝트 열기**로 흐름도·코드·API 교체 가이드를 먼저 둘러볼 수 있습니다. (예시 에이전트를 실제로 실행하려면 키가 필요합니다.)

---

## 2. 수업 따라하기

수업 시간에는 아래 순서대로 진행합니다. 각 단계 끝의 **✔ 확인**이 보이면 다음 단계로 넘어갑니다.

### 실습 1. 예시 프로젝트 둘러보기 (5분)

1. 홈 화면 아래 **예시 프로젝트 열기 (대출 한도 상담)** 를 누릅니다.
2. 오른쪽 **흐름** 탭에서 그래프를 봅니다. 노드를 하나씩 눌러 왼쪽에 나오는 설명(하는 일, AI가 판단하는 내용, 읽고 쓰는 State 칸, 다음 단계 조건, 수업 개념)을 읽습니다.
   - 검은 점이 있는 노드가 AI가 판단하는 곳입니다.
   - 점선 화살표는 조건에 따라 가는 길(조건부 엣지)입니다.
3. **코드** 탭에서 만들어진 LangGraph 코드를 위에서부터 훑어봅니다. 수업 노트북과 같은 순서(환경 설정 → Tool → State → 노드 → 그래프 → 실행)입니다.
4. **API 교체** 탭에서 실제 사내 API로 바꿀 함수와 줄 번호를 확인합니다.

✔ 확인: 흐름 그래프에서 "심사역 확인" 노드를 찾고, 어떤 조건일 때 그 노드로 가는지 말할 수 있다.

### 실습 2. 예시 에이전트 실행해 보기 (5분, API 요금 발생)

1. 예시 프로젝트에서 **실행** 탭을 엽니다. 실행 탭에서는 설계 대화가 접히고, **왼쪽에 그래프, 오른쪽에 실행 기록**이 나란히 나옵니다. (대화를 다시 보려면 오른쪽 위 **설계 대화 펼치기**)
2. 입력을 그대로 두거나 바꿔서 **실행**을 누릅니다.
3. 노드가 지나가는 순서, Agent의 Tool 호출과 Emulator가 지어낸 응답을 차례로 봅니다.
   - 그래프 노드 위의 **번호**는 실행 순서이고, 오른쪽 기록의 번호와 같습니다.
   - 그래프의 노드를 누르면 오른쪽 기록에서 그 노드의 결과로 이동합니다. 기록에 마우스를 올리면 그래프에서 그 노드가 표시됩니다.
4. 희망 금액을 1억 원 이상으로 넣으면 **심사역 확인** 노드에서 그래프가 멈춥니다. 그래프의 그 노드에 **사람 확인 대기**가 표시되고, 오른쪽에 사람 확인(interrupt) 카드가 나옵니다. 선택지(승인 또는 반려)를 누르면 멈춘 곳부터 이어서 실행합니다.

✔ 확인: 실행 기록에서 Tool 호출 한 개를 찾아, 어떤 인자로 불렸고 Emulator가 무엇을 돌려줬는지 볼 수 있다.

### 실습 3. 내 에이전트 설계하기 (15분)

1. 왼쪽 메뉴의 **홈**을 눌러 홈 화면으로 갑니다.
2. 큰 입력창에 만들고 싶은 에이전트의 업무 흐름을 적습니다. 처음이라면 아래 예시 중 하나를 복사해 붙여 넣어도 됩니다.

   ```text
   카드 분실 신고가 들어오면 고객 정보를 조회해서 본인 확인을 하고, 카드를 정지한 뒤 재발급 안내를 한다.
   해외 사용 내역이 있으면 상담원 확인을 받는다.
   ```
   ```text
   고객의 예금 상품 문의를 받아 나이와 가입 목적을 물어보고, 상품 목록을 조회해 맞는 상품 2~3개를 추천한다.
   우대 금리 조건은 매뉴얼에서 찾아 함께 알려 준다.
   ```

3. **세부 항목**을 열어 사용하는 사람, 연결할 사내 시스템, 사람의 확인이 필요한 순간, 기억해야 할 것, 지켜야 할 규칙을 채웁니다. (비워 둬도 되지만, 적을수록 설계가 정확해집니다.)
4. **설계 시작**을 누르면 AI가 첫 설계안을 제안하고 오른쪽 **흐름** 탭에 그래프를 그립니다.
5. AI가 묻는 질문에는 선택지를 눌러 답합니다. 바꾸고 싶은 점은 아래 입력창에 자유롭게 적습니다.
   - 예: "본인 확인이 실패하면 바로 종료하지 말고 한 번 더 물어보게 해 줘"
   - 예: "정지 전에 사람 확인을 받도록 바꿔 줘"

✔ 확인: 흐름 그래프에 **Tool을 쓰는 노드**와 **조건에 따라 갈라지는 길**이 하나 이상 있다.

### 실습 4. 코드 만들고 실행하기 (15분, API 요금 발생)

1. 설계가 마음에 들면 **이 설계로 코드 만들기**를 누릅니다. 1~3분쯤 걸립니다.
   - AI가 코드를 쓰면 앱이 문법·수업 범위·그래프 조립을 검사하고, 문제가 있으면 AI가 다시 고칩니다.
2. **실행** 탭에서 입력을 넣고 실행합니다. 실습 2처럼 노드 순서와 Tool 호출을 확인합니다.
3. 설계를 바꾸면 기존 코드에 "설계 변경됨"이 표시됩니다. **바뀐 설계로 다시 만들기**를 누르면 새로 씁니다.

✔ 확인: 내 에이전트가 끝까지 실행되고 마지막 답이 나온다.

### 실습 5. 내려받아 Colab에서 돌려 보기 (10분)

1. **코드** 탭에서 **.ipynb (Colab)** 로 내려받습니다.
2. 아래 [3. 만든 코드 쓰기](#3-만든-코드-쓰기)를 따라 Colab에서 실행합니다.
3. **API 교체** 탭을 보면서, 실제 사내 API를 붙인다면 어느 함수를 바꿔야 하는지 확인합니다.

✔ 확인: Colab에서 마지막 셀까지 실행되고 결과가 나온다.

---

## 3. 만든 코드 쓰기

**Colab에서 (.ipynb)**
1. https://colab.research.google.com → **파일 → 노트북 업로드**로 받은 `.ipynb`를 엽니다. (방법 A로 앱을 켠 Colab과는 **다른 새 노트북**으로 엽니다.)
2. 왼쪽 열쇠 아이콘(보안 비밀)에 `OPENAI_API_KEY`(Claude면 `ANTHROPIC_API_KEY`)를 등록하고 **노트북 액세스**를 켭니다.
3. 위에서부터 셀을 차례로 실행합니다.

**내 컴퓨터에서 (.py)**
```bash
pip install -U langgraph "langchain[openai]"     # Claude면 "langchain[anthropic]"
python 받은파일.py
```
실행 전에 환경 변수 `OPENAI_API_KEY`(Claude면 `ANTHROPIC_API_KEY`)에 키를 넣어 둡니다.

### 실제 사내 API로 바꾸기

지금 Tool은 `LLMToolEmulator`가 Tool 설명(docstring)을 보고 결과를 지어냅니다. 실제 API와 연결할 때는 Tool마다 두 곳만 바꿉니다.

1. Tool 함수 본문의 `# [API 교체 지점]` 아래를 실제 API 호출로 바꾸고, 결과를 문자열(JSON 등)로 반환합니다.
2. `EMULATED_TOOLS = [...]` 목록에서 그 Tool 이름을 지웁니다. 목록에서 빠진 Tool은 Emulator가 가로채지 않고 실제 함수가 실행됩니다.

어느 줄을 바꿔야 하는지는 앱의 **API 교체** 탭과 내려받은 파일 맨 아래 "API 교체 가이드"에 나와 있습니다.

---

## 4. 수업 개념 읽기와 AI 튜터

왼쪽 **수업 개념**을 누르면 1주차(LangChain) 6개, 2주차(LangGraph) 9개 개념이 카드로 나옵니다. 카드를 누르면 그 개념을 한 페이지로 읽습니다.

- **개념 페이지 구성** (위에서 아래로)
  - **그림**: 개념의 흐름을 도식으로 보여 줍니다. 점선 화살표는 조건에 따라 가는 길입니다.
  - **개념 설명**: 왜 필요한지와 핵심 포인트
  - **핵심 용어**: 용어와 한 줄 뜻
  - **코드로 보기**: 수업 노트북 코드를 덩어리로 나눠, 덩어리마다 무슨 일을 하는지 설명합니다.
  - **주의할 점**: 자주 하는 실수
- 맨 위 목록 상자나 맨 아래 **이전·다음 개념**으로 다른 개념으로 넘어갑니다.
- **AI 튜터** (오른쪽 패널)
  - 설정에서 고른 GPT(또는 Claude)로 답합니다.
  - 질문하면 수업 노트북에서 근거를 찾아 **어느 주차·노트북·섹션에서 배웠는지**와 코드를 함께 알려 줍니다.
  - 답 아래 **참고한 수업 자료**를 누르면 그 개념 페이지로 이동합니다.
  - 튜터에게 물을 때마다 API 요금이 듭니다(질문 한 번에 AI 호출 2번: 자료 고르기 + 답변).

> 실습 중 막히면 흐름 그래프의 노드 설명에 나온 **수업 개념** 이름을 이 페이지에서 찾아 읽어 보세요.

---

## 5. 문제 해결

### Colab (방법 A)

| 증상 | 해결 |
|---|---|
| 링크를 눌렀는데 빈 화면, 403, 또는 로그인 화면이 나옴 | Colab과 **같은 브라우저, 같은 Google 계정**으로 열어야 합니다. 시크릿 창이나 다른 브라우저에서는 열리지 않습니다. 3단계 셀을 다시 실행해 새 링크를 누릅니다. |
| 3단계에서 `NameError: name 'APP_DIR' is not defined` | 런타임이 새로 시작된 상태입니다. 1단계부터 다시 실행합니다. |
| 3단계에서 "앱을 켜지 못했습니다" | 1단계 셀을 다시 실행한 뒤 3단계를 실행합니다. 그래도 같으면 셀 아래에 나온 기록을 강사에게 보여 줍니다. |
| 앱 화면에 "앱 서버에 연결하지 못했습니다" | Colab 런타임이 끊겼습니다. Colab 탭으로 돌아가 1단계부터 다시 실행하고 새 링크로 엽니다. |
| AI 답이나 실행 결과가 조금씩 나오지 않고 멈췄다가 한꺼번에 나옴 | Colab을 거쳐 화면에 전달되는 방식 때문에 그럴 수 있습니다. 화면에 "AI가 이어서 쓰는 중", "설계안을 그리는 중 · n자"가 보이면 기다리는 중이니 그대로 두면 결과가 나옵니다. 이전에 열어 둔 Colab이라면 1단계와 3단계 셀을 다시 실행해 최신 버전으로 바꿉니다. |

### Windows + VS Code (방법 B)

| 증상 | 해결 |
|---|---|
| `winget`을 찾을 수 없음 (`'winget'은(는) ... 아닙니다` / `The term 'winget' is not recognized`) | Microsoft Store에서 **앱 설치 관리자(App Installer)** 를 업데이트한 뒤 VS Code를 다시 엽니다. 회사 PC라 막혀 있으면 https://www.python.org/downloads/ 에서 설치 파일을 받아 실행하고, 첫 화면 아래 **Add python.exe to PATH**를 **꼭 체크**한 뒤 **Install Now**를 누릅니다. 그래도 어려우면 **방법 A(Colab)** 를 씁니다. |
| 설치했는데 `python --version`에서 Microsoft Store가 열리거나 "Python was not found" | VS Code를 **완전히 닫았다가 다시** 엽니다(B-5). 그래도 같으면 컴퓨터를 재시작합니다. 그래도 같으면 Windows **설정 → 앱 → 고급 앱 설정 → 앱 실행 별칭**에서 `python.exe`, `python3.exe` 두 개를 **끔**으로 바꿉니다. |
| `git`을 찾을 수 없음 | Git 설치 후 VS Code를 다시 열었는지 확인합니다. Git 설치가 안 되면 B-6의 **② ZIP으로 받기**를 씁니다. |
| "Python 3.10 이상이 필요합니다" | B-3의 명령어로 Python 3.12를 설치하고 VS Code를 다시 엽니다. |
| "패키지 설치에 실패했습니다" | 인터넷 연결을 확인합니다. 사내망이면 프록시가 필요할 수 있습니다. PowerShell이면 `$env:HTTPS_PROXY="http://프록시주소:포트"`, cmd면 `set HTTPS_PROXY=http://프록시주소:포트`를 입력한 뒤 다시 `python run.py`. 다시 실행하면 이어서 설치합니다. |
| 브라우저가 안 열림 | 터미널에 나온 주소(`http://127.0.0.1:8765` 등)를 브라우저에 직접 입력합니다. 8765가 이미 쓰이고 있으면 8766처럼 다른 번호가 나오니 터미널에 나온 주소를 그대로 씁니다. |
| "앱 서버에 연결하지 못했습니다" | 앱이 꺼졌습니다(터미널을 닫았거나 `Ctrl+C`를 눌렀음). 앱 폴더에서 `python run.py`를 다시 실행합니다. |
| 처음부터 다시 설치하고 싶음 | 앱을 끄고 폴더 안의 `.venv` 폴더를 지운 뒤 다시 실행합니다. |

### 공통 (앱 사용 중)

| 증상 | 해결 |
|---|---|
| "API Key가 올바르지 않습니다" | 설정에서 키를 다시 붙여 넣고 **연결 확인**을 누릅니다. 앞뒤 공백이 들어가지 않았는지 확인합니다. |
| "모델을 찾을 수 없습니다" / "권한이 없습니다" | 설정에서 **연결 확인**을 눌러 내 키로 쓸 수 있는 모델 목록을 다시 불러와 고릅니다. |
| "AI 서버에 연결하지 못했습니다" | 인터넷 연결, 사내망이면 OpenAI·Anthropic 접속이 허용되는지 확인합니다. |
| 실행이 오래 멈춰 있음 | 180초 동안 진행이 없으면 자동으로 멈춥니다. **중지** 후 다시 실행합니다. |
| 코드에 "확인할 문제"가 남음 | 대화창에 문제를 적어 설계를 고치거나 **코드 다시 만들기**를 누릅니다. |

---

## 6. 알아 두기

- **API Key, 만든 프로젝트, 튜터 대화가 저장되는 곳**
  - 방법 A(Colab): Colab 런타임 안(`data/` 폴더). 런타임이 끝나면 사라집니다.
  - 방법 B(내 컴퓨터): 앱 폴더 안의 `data/` 폴더. 이 폴더는 git에 올라가지 않습니다.
  - 키는 고른 AI 회사(OpenAI 또는 Anthropic)로만 전송됩니다.
- 앱은 `127.0.0.1`에서만 열려 있어 다른 사람이 접속할 수 없습니다. Colab에서도 앱 주소는 내 Google 계정으로 로그인한 브라우저에서만 열립니다.
- 설계 대화, 코드 만들기, 실행, 튜터 질문은 모두 API 요금이 듭니다. 작은 모델을 고르면 실습 한 번에 드는 비용이 적습니다.
- AI가 만든 코드는 실습용입니다. 실제 업무에 쓰기 전에는 반드시 담당 부서의 검토를 받으세요.

---

## 강사용

### 폴더 구조

```
KB-agent-builder/
├── colab_start.ipynb     Colab 시작 노트북 (방법 A: 설치 → 앱 켜기 → proxyPort 링크)
├── start_windows.bat / start_mac.command / start.sh   더블클릭 실행 파일
├── run.py                가상환경(.venv) 준비 → 패키지 설치 → 서버 실행 → 브라우저 열기
├── requirements.txt
├── app/                  서버 (FastAPI, 127.0.0.1에서만)
│   ├── main.py           API (설정, 설계 대화, 코드 만들기, 실행, 내려받기, 수업 개념, 튜터)
│   ├── course_scope.py   수업 범위 — 개념 목록, 허용 import, 금지 이름, 수업 문법 예시
│   ├── prompts.py        설계 대화·코드 작성·수정 지시문
│   ├── design.py         AI 응답(<reply>/<questions>/<design>/<status>) 해석, 설계 JSON 정리
│   ├── codegen.py        코드 작성 → 정적 검사 → 그래프 조립 확인 → 수정 반복, 노트북 변환, API 교체 지점
│   ├── runner.py         만든 코드를 별도 프로세스에서 불러와 그래프 구조 확인·실행(interrupt 포함)
│   ├── run_manager.py    실행 프로세스 관리 (멈춤/재개/중지)
│   ├── llm.py            GPT/Claude 호출 (공식 SDK, 스트리밍)
│   ├── settings.py       설정 저장 (data/settings.json)
│   ├── projects.py       프로젝트 저장 (data/projects/*.json)
│   ├── examples.py       예시 프로젝트 불러오기
│   ├── lessons.py        수업 개념 읽기 자료 (개념 설명, 용어, 단계별 코드 설명, 주의할 점)
│   ├── course_kb.json    수업 노트북 15개를 변환한 자료 (튜터의 답 근거)
│   └── tutor.py          AI 튜터 (수업 자료 검색 → 근거 고르기 → 답변)
├── tools/
│   └── build_course_kb.py  노트북 → app/course_kb.json 변환
├── web/                  화면 (HTML/CSS/JS, 빌드·CDN 없음)
│   └── js/figures.js     수업 개념 페이지의 그림
├── examples/             예시 프로젝트 (대출 한도 상담: 설계 JSON + 코드 본문)
└── data/                 (자동 생성) 설정, 프로젝트, 튜터 대화 — git에 올리지 않음
```

- Colab(방법 A)에서는 가상환경을 만들지 않고 Colab의 Python에 바로 설치한 뒤, `uvicorn app.main:app`을 백그라운드로 켜고 `google.colab.kernel.proxyPort`로 접속 링크를 만듭니다. 이 링크는 노트북을 연 Google 계정의 브라우저에서만 열립니다. ngrok 같은 공개 터널은 쓰지 마세요(앱에 API Key가 들어 있고 코드를 실행할 수 있습니다).
- 수업 범위를 바꾸려면 `app/course_scope.py`를 고칩니다. 설계 대화 지시문, 코드 작성 지시문, 코드 검사가 모두 이 파일을 기준으로 합니다.
- 수업 노트북을 고쳤다면 튜터 자료를 다시 만듭니다. 출력(실행 결과)과 그림은 빼고 마크다운·코드만 담습니다.
  ```bash
  .venv\Scripts\python tools\build_course_kb.py "<1주차 노트북 폴더>" "<2주차 노트북 폴더>"
  ```
  개념 페이지의 글과 코드 설명은 `app/lessons.py`에서, 그림은 `web/js/figures.js`에서 고칩니다.
- 생성 코드의 구성(섹션 번호, 주석 문체, 필수 규칙)은 `app/prompts.py`의 `codegen_system_prompt`에 있습니다.
- 환경 변수 `AGENT_BUILDER_PORT`로 포트를, `AGENT_BUILDER_NO_BROWSER=1`로 브라우저 자동 열기를 바꿀 수 있습니다. `OPENAI_API_KEY`/`ANTHROPIC_API_KEY` 환경 변수가 있으면 설정에 키를 넣지 않아도 씁니다.
- 고친 내용을 올릴 때는 `git add . && git commit -m "..." && git push` 하면 됩니다. `.venv/`와 `data/`는 `.gitignore`에 들어 있어 올라가지 않습니다 (API Key가 저장소에 들어가지 않습니다).
