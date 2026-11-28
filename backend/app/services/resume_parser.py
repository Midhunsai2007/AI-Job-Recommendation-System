import re
from typing import Dict, List, Tuple

import pymupdf


SKILL_TAXONOMY: Dict[str, List[Tuple[str, List[str]]]] = {
    "programming_languages": [
        ("Python", [r"\bpython\b", r"\bpython3\b"]),
        ("Java", [r"\bjava\b"]),
        ("JavaScript", [r"\bjavascript\b", r"\bjs\b", r"\bes6\b"]),
        ("TypeScript", [r"\btypescript\b", r"\bjs/ts\b", r"\bts/js\b"]),
        ("SQL", [r"\bsql\b"]),
        ("C++", [r"c\+\+"]),
        ("C#", [r"c#"]),
        ("Embedded C", [r"\bembedded\s+c\b"]),
        ("C", [r"\bc\s+programming\b", r"\bc/c\+\+\b", r"\bansi\s+c\b"]),
        ("Verilog", [r"\bverilog\b"]),
        ("SystemVerilog", [r"\bsystemverilog\b", r"\bsystem\s+verilog\b"]),
        ("VHDL", [r"\bvhdl\b"]),
        ("MATLAB", [r"\bmatlab\b"]),
        ("Go", [r"\bgolang\b", r"\bgo\s+(?:programming|language|backend|services)\b"]),
        ("R", [r"\br\s+programming\b", r"\brstudio\b"]),
        ("HTML", [r"\bhtml\b", r"\bhtml5\b"]),
        ("CSS", [r"\bcss\b", r"\bcss3\b"]),
        ("Bash", [r"\bbash\b", r"\bshell\s+scripting\b"]),
    ],
    "frameworks_tools": [
        ("FastAPI", [r"\bfastapi\b"]),
        ("Django", [r"\bdjango\b"]),
        ("Flask", [r"\bflask\b"]),
        ("Spring Boot", [r"\bspring\s*boot\b", r"\bspring\b"]),
        ("React", [r"\breact(?:\.js|js)?\b"]),
        ("Next.js", [r"\bnext(?:\.js|js)?\b"]),
        ("Node.js", [r"\bnode(?:\.js|js)?\b"]),
        ("Express", [r"\bexpress(?:\.js|js)?\b"]),
        ("Tailwind CSS", [r"\btailwind(?:\s*css)?\b"]),
        ("Vite", [r"\bvite\b"]),
        ("Flutter", [r"\bflutter\b"]),
        ("SQLAlchemy", [r"\bsqlalchemy\b"]),
        ("Pandas", [r"\bpandas\b"]),
        ("NumPy", [r"\bnumpy\b"]),
        ("Scikit-learn", [r"\bscikit[\s-]+learn\b", r"\bsklearn\b"]),
        ("PyTorch", [r"\bpytorch\b"]),
        ("TensorFlow", [r"\btensorflow\b"]),
        ("Sentence Transformers", [r"\bsentence[\s-]+transformers\b"]),
        ("FAISS", [r"\bfaiss\b"]),
        ("LangChain", [r"\blangchain\b"]),
        ("Git", [r"\bgit\b", r"\bgithub\b"]),
        ("Docker", [r"\bdocker\b"]),
        ("Kubernetes", [r"\bkubernetes\b", r"\bk8s\b"]),
        ("Terraform", [r"\bterraform\b"]),
        ("Pytest", [r"\bpytest\b"]),
        ("JUnit", [r"\bjunit\b"]),
        ("Jest", [r"\bjest\b"]),
        ("Maven", [r"\bmaven\b"]),
        ("Airflow", [r"\bairflow\b"]),
        ("Spark", [r"\bspark\b", r"\bpyspark\b"]),
        ("Kafka", [r"\bkafka\b"]),
        ("Power BI", [r"\bpower\s*bi\b"]),
        ("Tableau", [r"\btableau\b"]),
        ("Excel", [r"\bexcel\b"]),
        ("Figma", [r"\bfigma\b"]),
        ("Linux", [r"\blinux\b", r"\bubuntu\b"]),
        # ECE / Embedded / VLSI Tools
        ("Simulink", [r"\bsimulink\b"]),
        ("STM32", [r"\bstm32\b"]),
        ("ARM Cortex", [r"\barm\s*cortex\b", r"\barm\b"]),
        ("Arduino", [r"\barduino\b"]),
        ("Raspberry Pi", [r"\braspberry\s*pi\b"]),
        ("RTOS", [r"\brtos\b", r"\bfreertos\b"]),
        ("FPGA", [r"\bfpga\b"]),
        ("Vivado", [r"\bvivado\b", r"\bxilinx\b"]),
        ("Cadence", [r"\bcadence\b", r"\bvirtuoso\b"]),
        ("LTspice", [r"\bltspice\b", r"\bpspice\b"]),
        ("PCB Design", [r"\bpcb\s+design\b", r"\bkicad\b", r"\baltium\b", r"\beagle\b"]),
        # Mechanical / CAD / CAE / Automation Tools
        ("AutoCAD", [r"\bautocad\b"]),
        ("SolidWorks", [r"\bsolidworks\b"]),
        ("CATIA", [r"\bcatia\b"]),
        ("ANSYS", [r"\bansys\b"]),
        ("Creo", [r"\bcreo\b", r"\bpro/e\b"]),
        ("Fusion 360", [r"\bfusion\s*360\b"]),
        ("ROS", [r"\bros2?\b", r"\brobot\s+operating\s+system\b"]),
        ("PLC", [r"\bplc\b", r"\bsiemens\s+tia\b"]),
        ("SCADA", [r"\bscada\b"]),
    ],
    "databases_cloud": [
        ("PostgreSQL", [r"\bpostgresql\b", r"\bpostgres\b"]),
        ("MySQL", [r"\bmysql\b"]),
        ("MongoDB", [r"\bmongodb\b"]),
        ("Redis", [r"\bredis\b"]),
        ("AWS", [r"\baws\b", r"\bamazon\s+web\s+services\b"]),
        ("GCP", [r"\bgcp\b", r"\bgoogle\s+cloud\b"]),
        ("Azure", [r"\bazure\b"]),
    ],
    "concepts_practices": [
        ("REST API", [r"\brest\s*api(?:s)?\b", r"\brestful\b"]),
        ("GraphQL", [r"\bgraphql\b"]),
        ("Microservices", [r"\bmicroservices?\b"]),
        ("Machine Learning", [r"\bmachine\s+learning\b"]),
        ("Generative AI", [r"\bgenerative\s+ai\b", r"\bgen\s*ai\b"]),
        ("LLM", [r"\bllm(?:s)?\b", r"\blarge\s+language\s+models?\b"]),
        ("RAG", [r"\brag\b", r"\bretrieval[\s-]+augmented\b"]),
        ("NLP", [r"\bnlp\b", r"\bnatural\s+language\s+processing\b"]),
        ("MLOps", [r"\bmlops\b"]),
        ("Cybersecurity", [r"\bcybersecurity\b", r"\bcyber\s+security\b", r"\binformation\s+security\b"]),
        ("Network Security", [r"\bnetwork\s+security\b", r"\bsiem\b", r"\bfirewall\b"]),
        ("Data Structures", [r"\bdata\s+structures?\b"]),
        ("Algorithms", [r"\balgorithms?\b"]),
        ("OOP", [r"\boop\b", r"\bobject[\s-]+oriented\b"]),
        ("CI/CD", [r"\bci/cd\b", r"\bgithub\s+actions\b"]),
        ("Data Visualization", [r"\bdata\s+visualization\b"]),
        ("Statistics", [r"\bstatistics\b", r"\bstatistical\b"]),
        ("System Design", [r"\bsystem\s+design\b"]),
        ("A/B Testing", [r"\ba/b\s+testing\b"]),
        # ECE & Mechanical Engineering Concepts
        ("RTL Design", [r"\brtl\b", r"\brtl\s+design\b"]),
        ("IoT", [r"\biot\b", r"\binternet\s+of\s+things\b"]),
        ("I2C", [r"\bi2c\b"]),
        ("SPI", [r"\bspi\b"]),
        ("UART", [r"\buart\b"]),
        ("CAN Bus", [r"\bcan\s+bus\b", r"\bcan\s+protocol\b"]),
        ("Signal Processing", [r"\bsignal\s+processing\b", r"\bdsp\b"]),
        ("RF Engineering", [r"\brf\b", r"\bantenna\b", r"\b5g\b", r"\bwireless\s+communication\b"]),
        ("FEA", [r"\bfea\b", r"\bfinite\s+element\b"]),
        ("CFD", [r"\bcfd\b", r"\bcomputational\s+fluid\b"]),
        ("GD&T", [r"\bgd&t\b", r"\bgeometric\s+dimensioning\b"]),
        ("Thermodynamics", [r"\bthermodynamics\b", r"\bheat\s+transfer\b"]),
        ("Fluid Mechanics", [r"\bfluid\s+mechanics\b"]),
        ("CNC", [r"\bcnc\b", r"\bcam\b"]),
        ("Robotics", [r"\brobotics\b", r"\bmechatronics\b"]),
        ("EV Powertrain", [r"\bev\b", r"\belectric\s+vehicle\b", r"\bbms\b", r"\bbattery\s+management\b"]),
        ("Control Systems", [r"\bcontrol\s+systems?\b", r"\bpid\b"]),
        ("Six Sigma", [r"\bsix\s+sigma\b", r"\blean\s+manufacturing\b"]),
    ],
}

SECTION_HEADERS = {
    "summary": ["summary", "profile", "objective", "about me", "professional summary", "career objective"],
    "skills": ["skills", "technical skills", "core competencies", "core skills", "technologies", "tech stack", "skills & technologies"],
    "education": ["education", "academic background", "qualifications", "academic qualifications"],
    "experience": ["experience", "work experience", "professional experience", "work history", "employment", "internship", "internships"],
    "projects": ["projects", "academic projects", "personal projects", "key projects", "relevant projects"],
}


def extract_text_from_pdf_bytes(pdf_bytes: bytes) -> str:
    """Extract clean text from PDF bytes using PyMuPDF (fitz)."""
    if not pdf_bytes:
        raise ValueError("Uploaded PDF file is empty.")

    try:
        doc = pymupdf.open(stream=pdf_bytes, filetype="pdf")
    except Exception as exc:
        raise ValueError(f"Could not read PDF document: {exc}") from exc

    pages_text: List[str] = []
    try:
        for page in doc:
            text = page.get_text("text")
            if text:
                pages_text.append(text.strip())
    finally:
        doc.close()

    combined = "\n".join(pages_text).strip()
    if not combined:
        raise ValueError("No readable text could be extracted from the uploaded PDF.")
    return combined


def extract_contact_info(text: str) -> Dict[str, str]:
    email_match = re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text)
    phone_match = re.search(
        r"(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{3}\)?[\s-]?)?\d{3,5}[\s-]?\d{4,5}",
        text,
    )

    lines = [line.strip() for line in text.splitlines() if line.strip()]
    candidate_name = ""
    for line in lines[:5]:
        if "@" in line or re.search(r"\d{5,}", line) or "http" in line.lower():
            continue
        if any(kw in line.lower() for kw in ["resume", "curriculum vitae", "cv", "summary", "profile"]):
            continue
        words = line.split()
        if 1 <= len(words) <= 5 and len(line) <= 60:
            candidate_name = line
            break

    return {
        "name": candidate_name,
        "email": email_match.group(0) if email_match else "",
        "phone": phone_match.group(0).strip() if phone_match else "",
    }


def _split_sections(text: str) -> Dict[str, List[str]]:
    sections: Dict[str, List[str]] = {key: [] for key in SECTION_HEADERS}
    current_section: str | None = None

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        normalized = re.sub(r"[:\-|•]+$", "", line).strip().lower()

        matched_header = None
        if len(normalized) <= 45:
            for sec_key, aliases in SECTION_HEADERS.items():
                if normalized in aliases:
                    matched_header = sec_key
                    break

        if matched_header:
            current_section = matched_header
            continue

        if current_section:
            sections[current_section].append(line)

    return sections


def extract_skills_with_categories(text: str) -> Tuple[List[Dict[str, str]], Dict[str, List[str]]]:
    lowered = text.lower()
    extracted: List[Dict[str, str]] = []
    categorized: Dict[str, List[str]] = {
        "programming_languages": [],
        "frameworks_tools": [],
        "databases_cloud": [],
        "concepts_practices": [],
    }
    seen = set()

    for category, skill_defs in SKILL_TAXONOMY.items():
        for canonical_name, patterns in skill_defs:
            if any(re.search(pat, lowered, flags=re.IGNORECASE) for pat in patterns):
                key = canonical_name.lower()
                if key not in seen:
                    seen.add(key)
                    extracted.append(
                        {
                            "skill_name": canonical_name,
                            "category": category,
                            "source": "extracted",
                        }
                    )
                    categorized[category].append(canonical_name)

    return extracted, categorized


def categorize_skill_list(skills: List[Dict[str, str]]) -> Dict[str, List[str]]:
    grouped: Dict[str, List[str]] = {
        "programming_languages": [],
        "frameworks_tools": [],
        "databases_cloud": [],
        "concepts_practices": [],
        "technical": [],
    }
    for s in skills:
        cat = s.get("category", "technical")
        if cat not in grouped:
            grouped[cat] = []
        grouped[cat].append(s["skill_name"])
    return {k: v for k, v in grouped.items() if v}


def parse_resume_text(raw_text: str) -> Dict:
    contact = extract_contact_info(raw_text)
    sections = _split_sections(raw_text)
    skills, categorized = extract_skills_with_categories(raw_text)

    summary_lines = sections.get("summary", [])
    if summary_lines:
        summary = " ".join(summary_lines[:4])
    else:
        skill_names = [s["skill_name"] for s in skills[:8]]
        summary = (
            f"Candidate resume parsed with {len(skills)} identified technical skills"
            + (f" including {', '.join(skill_names)}." if skill_names else ".")
        )

    return {
        "candidate_name": contact["name"],
        "candidate_email": contact["email"],
        "candidate_phone": contact["phone"],
        "summary": summary,
        "education": sections.get("education", [])[:10],
        "experience": sections.get("experience", [])[:15],
        "projects": sections.get("projects", [])[:15],
        "skills": skills,
        "categorized_skills": categorized,
    }
