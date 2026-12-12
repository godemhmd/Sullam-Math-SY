import re
import sympy as sp
from sympy.parsing.sympy_parser import (
    parse_expr,
    standard_transformations,
    implicit_multiplication_application,
    convert_xor,
)

TRANSFORMATIONS = standard_transformations + (
    implicit_multiplication_application,
    convert_xor,
)


def sy_latex(expr) -> str:
    s = sp.latex(expr)
    s = s.replace("\\log", "\\ln")
    s = s.replace("\\left(", "(").replace("\\right)", ")")
    return s


def normalize_arabic_math(text: str) -> str:
    """توحيد الرموز العربية والأرقام الهندية إلى صيغة يفهمها SymPy"""
    arabic_digits = "٠١٢٣٤٥٦٧٨٩"
    english_digits = "0123456789"
    trans_table = str.maketrans(arabic_digits, english_digits)
    text = text.translate(trans_table)

    replacements = {
        "س": "x",
        "ع": "y",
        "ص": "y",
        "×": "*",
        "÷": "/",
        "−": "-",
        "–": "-",
        "√": "sqrt",
        "جا": "sin",
        "جتا": "cos",
        "ظا": "tan",
        "لو": "log",
    }
    for old, new in replacements.items():
        text = text.replace(old, new)

    text = re.sub(r"\bln\s*\(", "log(", text)
    return text.strip()


def extract_logarithm_arguments(expr_str: str) -> list:
    """استخراج ما بداخل كل لوغاريتم لتحديد مجموعة التعريف"""
    args = []
    pattern = re.finditer(r"log\s*\(", expr_str)
    for match in pattern:
        start = match.end()
        depth = 1
        i = start
        while i < len(expr_str) and depth > 0:
            if expr_str[i] == "(":
                depth += 1
            elif expr_str[i] == ")":
                depth -= 1
            i += 1
        if depth == 0:
            inner = expr_str[start : i - 1].strip()
            if inner:
                args.append(inner)
    return args


def solve_with_sympy(problem_text: str, grade_stage: str = "highschool") -> dict | None:
    """
    محاولة حل المسألة رمزياً وفق خطوات الكتاب المدرسي.
    تُعيد قاموساً منظماً بالخطوات، أو None إذا كانت المسألة كلامية/هندسية تحتاج Gemini.
    """
    cleaned = normalize_arabic_math(problem_text)

    arabic_words = re.findall(r"[\u0600-\u06FF]{3,}", cleaned)
    if len(arabic_words) > 2 or "=" not in cleaned:
        return None

    try:
        x = sp.Symbol("x", real=True)
        local_dict = {"x": x, "e": sp.E, "pi": sp.pi, "ln": sp.log, "log": sp.log}

        lhs_str, rhs_str = cleaned.split("=", 1)
        lhs = parse_expr(lhs_str, local_dict=local_dict, transformations=TRANSFORMATIONS)
        rhs = parse_expr(rhs_str, local_dict=local_dict, transformations=TRANSFORMATIONS)
        equation = sp.Eq(lhs, rhs)

        steps = []
        domain_set = sp.S.Reals
        has_log = "log(" in cleaned

        if has_log:
            raw_args = extract_logarithm_arguments(cleaned)
            conditions_latex = []
            for arg_str in raw_args:
                arg_expr = parse_expr(arg_str, local_dict=local_dict, transformations=TRANSFORMATIONS)
                cond_sol = sp.solveset(arg_expr > 0, x, domain=sp.S.Reals)
                domain_set = sp.Intersection(domain_set, cond_sol)
                conditions_latex.append(f"{sy_latex(arg_expr)} > 0 \\Rightarrow x \\in {sy_latex(cond_sol)}")

            steps.append({
                "title": "تحديد مجموعة التعريف (شرط الحل)",
                "reason": "في المنهاج السوري، يجب أن يكون ما داخل اللوغاريتم أكبر تماماً من الصفر قبل البدء بالحل.",
                "math": " \\quad , \\quad ".join(conditions_latex) + f" \\\\ \\text{{مجموعة التعريف المشتركة: }} D = {sy_latex(domain_set)}",
                "tip": "انتبه! نسيان مجموعة التعريف أو عدم رفض الحلول الخارجة عنها يُفقدك جزءاً أساسياً من العلامة في الفحص."
            })

        simplified_expr = sp.simplify(lhs - rhs)
        steps.append({
            "title": "نقل الحدود وتبسيط المعادلة",
            "reason": "نجعل الطرف الأيمن مساوياً للصفر ونطبّق الخواص الجبرية أو اللوغاريتمية لتبسيط العبارة.",
            "math": f"{sy_latex(lhs)} = {sy_latex(rhs)} \\Longrightarrow {sy_latex(simplified_expr)} = 0",
            "tip": ""
        })

        poly = None
        if simplified_expr.is_polynomial(x):
            poly = sp.Poly(simplified_expr, x)

        if poly and poly.degree() == 2 and grade_stage in ["middle", "highschool"]:
            a, b, c = poly.all_coeffs()
            delta = sp.simplify(b**2 - 4 * a * c)
            steps.append({
                "title": "حساب المميز (Δ) لمعادلة الدرجة الثانية",
                "reason": f"نحدد الأمثال: a = {sy_latex(a)} ، b = {sy_latex(b)} ، c = {sy_latex(c)} ثم نطبق القانون Δ = b² - 4ac.",
                "math": f"\\Delta = ({sy_latex(b)})^2 - 4({sy_latex(a)})({sy_latex(c)}) = {sy_latex(delta)}",
                "tip": "إذا كان Δ > 0 للمعادلة حلان حقيقيان مختلفان، وإذا كان Δ = 0 حل مضاعف، وإذا كان Δ < 0 مستحيلة الحل في ℝ."
            })

        raw_solutions = sp.solve(equation, x)
        accepted_solutions = []
        check_lines = []

        for sol in raw_solutions:
            sol_simplified = sp.simplify(sol)
            if has_log:
                is_valid = domain_set.contains(sol_simplified)
                if is_valid == True:
                    accepted_solutions.append(sol_simplified)
                    check_lines.append(f"x = {sy_latex(sol_simplified)} \\in D \\quad (\\text{{مقبول}})")
                else:
                    check_lines.append(f"x = {sy_latex(sol_simplified)} \\notin D \\quad (\\text{{مرفوض}})")
            else:
                accepted_solutions.append(sol_simplified)
                check_lines.append(f"x = {sy_latex(sol_simplified)}")

        if check_lines:
            steps.append({
                "title": "إيجاد الحلول والتحقق من انتمائها لمجموعة التعريف" if has_log else "استخراج قيم المجهول",
                "reason": "نقارن كل حل نتج معنا مع مجموعة التعريف D لقبوله أو رفضه." if has_log else "نوجد القيم التي تحقق المعادلة.",
                "math": " \\\\ ".join(check_lines),
                "tip": ""
            })

        final_set = sp.FiniteSet(*accepted_solutions) if accepted_solutions else sp.EmptySet
        final_answer_latex = f"S = {sy_latex(final_set)}"

        return {
            "source": "sympy",
            "problem_latex": f"{sy_latex(lhs)} = {sy_latex(rhs)}",
            "steps": steps,
            "final_answer": final_answer_latex,
            "has_plot": True,
            "plot_expr": str(lhs - rhs),
        }

    except Exception:
        return None
