const CURRICULUM_MAP = {
    elementary: {
        grades: ["الصف الأول الابتدائي", "الصف الثاني الابتدائي", "الصف الثالث الابتدائي", "الصف الرابع الابتدائي", "الصف الخامس الابتدائي", "الصف السادس الابتدائي"],
        subjects: ["الحساب والعمليات الأساسية", "الكسور والأعداد العشرية", "الهندسة والقياس"]
    },
    middle: {
        grades: ["الصف السابع الأساسي", "الصف الثامن الأساسي", "الصف التاسع الأساسي (شهادة التعليم الأساسي)"],
        subjects: ["الجبر", "الهندسة"]
    },
    highschool: {
        grades: ["الصف العاشر الأساسي", "الحادي عشر العلمي", "الحادي عشر الأدبي", "الثالث الثانوي العلمي - البكالوريا", "الثالث الثانوي الأدبي - البكالوريا"],
        subjects: ["التحليل الرياضي", "الجبر", "الهندسة في الفراغ والأشعة", "الاحتمالات والإحصاء"]
    }
};

const stageSelect = document.getElementById("stageSelect");
const gradeSelect = document.getElementById("gradeSelect");
const subjectSelect = document.getElementById("subjectSelect");
const themeToggle = document.getElementById("themeToggle");
const problemInput = document.getElementById("problemInput");
const imageInput = document.getElementById("imageInput");
const imagePreviewBox = document.getElementById("imagePreviewBox");
const imageName = document.getElementById("imageName");
const removeImageBtn = document.getElementById("removeImageBtn");
const solveBtn = document.getElementById("solveBtn");
const loader = document.getElementById("loader");
const solutionSection = document.getElementById("solutionSection");
const engineBadge = document.getElementById("engineBadge");
const problemDisplay = document.getElementById("problemDisplay");
const stepsContainer = document.getElementById("stepsContainer");
const finalAnswerDisplay = document.getElementById("finalAnswerDisplay");
const practiceBox = document.getElementById("practiceBox");
const practiceText = document.getElementById("practiceText");
const tryPracticeBtn = document.getElementById("tryPracticeBtn");
const stepModeBtn = document.getElementById("stepModeBtn");
const revealNextBtn = document.getElementById("revealNextBtn");
const saveSolutionBtn = document.getElementById("saveSolutionBtn");
const notebookBtn = document.getElementById("notebookBtn");
const notebookDrawer = document.getElementById("notebookDrawer");
const closeDrawerBtn = document.getElementById("closeDrawerBtn");
const notebookList = document.getElementById("notebookList");
const savedCount = document.getElementById("savedCount");

let currentSolutionData = null;
let stepByStepMode = false;
let revealedCount = 0;

function initTheme() {
    const savedTheme = localStorage.getItem("sullam_theme") || "light";
    document.documentElement.setAttribute("data-theme", savedTheme);
    if(themeToggle) themeToggle.textContent = savedTheme === "dark" ? "☀️" : "🌙";
}

if(themeToggle) themeToggle.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("sullam_theme", next);
    if(themeToggle) themeToggle.textContent = next === "dark" ? "☀️" : "🌙";
});

function populateGradesAndSubjects() {
    const stage = stageSelect.value;
    const config = CURRICULUM_MAP[stage];
    gradeSelect.innerHTML = config.grades.map(g => `<option value="${g}">${g}</option>`).join("");
    subjectSelect.innerHTML = config.subjects.map(s => `<option value="${s}">${s}</option>`).join("");
    if (stage === "highschool") gradeSelect.value = "الثالث الثانوي العلمي - البكالوريا";
}
stageSelect.addEventListener("change", populateGradesAndSubjects);
document.querySelectorAll(".kb-tab").forEach(tab => {
    tab.addEventListener("click", () => {
        document.querySelectorAll(".kb-tab").forEach(t => t.classList.remove("active"));
        document.querySelectorAll(".kb-grid").forEach(g => g.classList.remove("active"));
        tab.classList.add("active");
        document.getElementById(`tab-${tab.dataset.tab}`).classList.add("active");
    });
});

document.querySelectorAll(".kb-grid button").forEach(btn => {
    btn.addEventListener("click", () => {
        const textToInsert = btn.dataset.insert;
        const start = problemInput.selectionStart;
        const end = problemInput.selectionEnd;
        const val = problemInput.value;
        problemInput.value = val.substring(0, start) + textToInsert + val.substring(end);
        problemInput.focus();
        const cursorOffset = textToInsert.endsWith("()") ? start + textToInsert.length - 1 : start + textToInsert.length;
        problemInput.setSelectionRange(cursorOffset, cursorOffset);
    });
});

imageInput.addEventListener("change", () => {
    if (imageInput.files.length > 0) {
        imageName.textContent = `📎 صورة مرفقة: ${imageInput.files[0].name}`;
        imagePreviewBox.classList.remove("hidden");
    }
});

removeImageBtn.addEventListener("click", () => {
    imageInput.value = "";
    imagePreviewBox.classList.add("hidden");
});

solveBtn.addEventListener("click", async () => {
    const text = problemInput.value.trim();
    const file = imageInput.files[0];
    if (!text && !file) {
        alert("يرجى كتابة نص المسألة أو إرفاق صورة واضحة لها.");
        return;
    }
    const formData = new FormData();
    formData.append("problem_text", text);
    formData.append("stage", stageSelect.value);
    formData.append("grade", gradeSelect.value);
    formData.append("subject", subjectSelect.value);
    if (file) formData.append("image", file);

    loader.classList.remove("hidden");
    solutionSection.classList.add("hidden");

    try {
        const res = await fetch("/api/solve", { method: "POST", body: formData });
        const result = await res.json();
        if (!res.ok) throw new Error(result.detail || "فشل تحليل المسألة");
        renderSolution(result.data);
    } catch (err) {
        alert(`تنبيه: ${err.message}`);
    } finally {
        loader.classList.add("hidden");
    }
});

function formatMathTextSafe(rawText) {
    return renderBookFractions(rawText);
}

function renderMathSafe() {
    formatFallbackMath();
    if (window.renderMathInElement) {
        try {
            const card = document.getElementById("solutionSection");
            if (card) {
                renderMathInElement(card, {
                    delimiters: [
                        {left: "$$", right: "$$", display: true},
                        {left: "$", right: "$", display: false},
                        {left: "\\(", right: "\\)", display: false},
                        {left: "\\[", right: "\\]", display: true}
                    ],
                    throwOnError: false
                });
            }
        } catch (e) {}
    }
}

function formatFallbackMath() {
    document.querySelectorAll(".step-math, .final-math, .problem-display, .practice-box").forEach(el => {
        if (window.renderMathInElement && (el.innerHTML.includes("$$") || el.innerHTML.includes("$"))) {
            return;
        }
        let s = el.innerHTML;
        const fracHtml = '<span style="display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;margin:0 5px;line-height:1.2;"><span style="border-bottom:1.5px solid currentColor;padding:0 5px;">$1</span><span style="padding:0 5px;">$2</span></span>';
        s = s.replace(/\$\$|\$/g, "")
             .replace(/\\n|\n/g, "<br>")
             .replace(/\\?text\{([^{}]+)\}/g, '<span dir="rtl" style="font-family:Cairo,sans-serif;font-weight:700;">$1</span>')
             .replace(/\\?frac\{([^{}]+)\}\{([^{}]+)\}/g, fracHtml)
             .replace(/\\?frac\{([^{}]+)\}\{([^{}]+)\}/g, fracHtml)
             .replace(/\\?sqrt\{([^{}]+)\}/g, "√($1)")
             .replace(/\\?infty/g, "∞")
             .replace(/\\?mathbb\{N\}/g, "ℕ")
             .replace(/\\?mathbb\{R\}/g, "ℝ")
             .replace(/\\?in(?![a-zA-Z])/g, "∈")
             .replace(/\\?lim_\{([^{}]+)\}/g, "lim<sub>$1</sub> ")
             .replace(/\\?to(?![a-zA-Z])/g, "→")
             .replace(/\\?implies|\\?Rightarrow|\\?Longrightarrow/g, " ⇒ ")
             .replace(/\\?leq|\\?le(?![a-zA-Z])/g, " ≤ ")
             .replace(/\\?geq|\\?ge(?![a-zA-Z])/g, " ≥ ")
             .replace(/\\?neq/g, " ≠ ")
             .replace(/\\?div/g, " ÷ ")
             .replace(/\\?times|\\?cdot/g, " × ")
             .replace(/\\?quad/g, " &nbsp;&nbsp; ")
             .replace(/\\?left\(|\\?right\)/g, "")
             .replace(/\\\\/g, "<br>");
        el.innerHTML = s;
    });
}

function renderSolution(data) {
    currentSolutionData = data;
    stepByStepMode = false;
    revealedCount = data.steps ? data.steps.length : 0;
    if (revealNextBtn) revealNextBtn.classList.add("hidden");
    engineBadge.textContent = data.source === "sympy" ? "محرك الحساب الدقيق (SymPy)" : (data.source || "المعلم الذكي للمنهاج السوري");
    problemDisplay.innerHTML = `<strong>المسألة:</strong> $$${data.problem_latex}$$`;
    stepsContainer.innerHTML = "";
    (data.steps || []).forEach((step, idx) => {
        const stepDiv = document.createElement("div");
        stepDiv.className = "step-item";
        stepDiv.innerHTML = `<div class="step-title"><span class="step-num">${idx + 1}</span><span>${step.title}</span></div><p class="step-reason">${step.reason}</p><div class="step-math">$$${step.math}$$</div>${step.tip ? `<div class="step-tip">💡 <strong>ملاحظة هامة:</strong> ${step.tip}</div>` : ""}`;
        stepsContainer.appendChild(stepDiv);
    });
    finalAnswerDisplay.innerHTML = `$$${data.final_answer}$$`;
    if (data.practice_problem) {
        practiceText.textContent = data.practice_problem;
        practiceBox.classList.remove("hidden");
    } else {
        practiceBox.classList.add("hidden");
    }
    solutionSection.classList.remove("hidden");
    renderMathSafe();
}

if (revealNextBtn) revealNextBtn.classList.add("hidden");

stepModeBtn.addEventListener("click", () => {
    const items = stepsContainer.querySelectorAll(".step-item");
    if (items.length <= 1) return;
    stepByStepMode = !stepByStepMode;
    if (stepByStepMode) {
        revealedCount = 1;
        items.forEach((el, i) => { if (i > 0) el.classList.add("hidden"); });
        revealNextBtn.classList.remove("hidden");
        stepModeBtn.textContent = "👁️ عرض الكل";
    } else {
        items.forEach(el => el.classList.remove("hidden"));
        revealNextBtn.classList.add("hidden");
        stepModeBtn.textContent = "👁️ كشف تدريجي";
    }
});

revealNextBtn.addEventListener("click", () => {
    const items = stepsContainer.querySelectorAll(".step-item");
    if (revealedCount < items.length) {
        items[revealedCount].classList.remove("hidden");
        revealedCount++;
        renderMathSafe();
    }
    if (revealedCount >= items.length) revealNextBtn.classList.add("hidden");
});

tryPracticeBtn.addEventListener("click", () => {
    problemInput.value = practiceText.textContent;
    window.scrollTo({ top: 0, behavior: "smooth" });
});

saveSolutionBtn.addEventListener("click", async () => {
    if (!currentSolutionData) return;
    const title = problemInput.value.trim() || currentSolutionData.problem_latex || "مسألة محفوظة";
    const res = await fetch("/api/notebook", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: title.substring(0, 80), stage: stageSelect.value, grade: gradeSelect.value, subject: subjectSelect.value, solution: currentSolutionData })
    });
    if (res.ok) { alert("تم حفظ المسألة والحل في دفتري بنجاح!"); loadNotebook(); }
});

async function loadNotebook() {
    const res = await fetch("/api/notebook");
    const data = await res.json();
    const items = data.items || [];
    savedCount.textContent = items.length;
    if (items.length === 0) { notebookList.innerHTML = `<p class="empty-msg">لا توجد مسائل محفوظة بعد.</p>`; return; }
    notebookList.innerHTML = items.map(item => `<div class="saved-card"><div class="saved-card-meta">${item.grade} • ${item.subject}</div><div class="saved-card-title">${item.title}</div><div class="saved-card-actions"><button class="btn-outline" onclick='openSavedItem(${item.id})'>📖 عرض الحل</button><button class="btn-outline" style="color:#dc2626" onclick='deleteSavedItem(${item.id})'>🗑️</button></div></div>`).join("");
    window._savedItemsCache = items;
}

window.openSavedItem = function(id) {
    const item = (window._savedItemsCache || []).find(x => x.id === id);
    if (item) { renderSolution(item.solution); notebookDrawer.classList.add("hidden"); }
};

window.deleteSavedItem = async function(id) {
    await fetch(`/api/notebook/${id}`, { method: "DELETE" });
    loadNotebook();
};

notebookBtn.addEventListener("click", () => { loadNotebook(); notebookDrawer.classList.remove("hidden"); });
closeDrawerBtn.addEventListener("click", () => { notebookDrawer.classList.add("hidden"); });

initTheme();
populateGradesAndSubjects();
loadNotebook();

// إدارة فتح الكاميرا المباشرة (WebRTC) للحاسوب والهاتف
const openCameraBtn = document.getElementById("openCameraBtn");
const cameraInput = document.getElementById("cameraInput");
const cameraModal = document.getElementById("cameraModal");
const closeCameraBtn = document.getElementById("closeCameraBtn");
const cameraVideo = document.getElementById("cameraVideo");
const cameraCanvas = document.getElementById("cameraCanvas");
const capturePhotoBtn = document.getElementById("capturePhotoBtn");
let cameraStream = null;

function stopCameraStream() {
    if (cameraStream) {
        cameraStream.getTracks().forEach(track => track.stop());
        cameraStream = null;
    }
    cameraModal.classList.add("hidden");
}
window.stopCameraStream = stopCameraStream;

openCameraBtn.addEventListener("click", async () => {
    try {
        cameraStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: "environment" } },
            audio: false
        });
        cameraVideo.srcObject = cameraStream;
        cameraModal.classList.remove("hidden");
    } catch (err) {
        // في حال عدم توفر الكاميرا المباشرة، افتح كاميرا الهاتف مباشرة عبر حقل الكاميرا المخصص وليس المعرض أبداً
        if (cameraInput) {
            cameraInput.click();
        } else {
            alert("تعذر الوصول إلى كاميرا الجهاز.");
        }
    }
});

if (cameraInput) {
    cameraInput.addEventListener("change", () => {
        if (cameraInput.files.length > 0) {
            const dataTransfer = new DataTransfer();
            dataTransfer.items.add(cameraInput.files[0]);
            imageInput.files = dataTransfer.files;
            imageName.textContent = `📷 صورة ملتقطة بالكاميرا: ${cameraInput.files[0].name}`;
            imagePreviewBox.classList.remove("hidden");
        }
    });
}

closeCameraBtn.addEventListener("click", stopCameraStream);

capturePhotoBtn.addEventListener("click", () => {
    if (!cameraVideo.videoWidth) return;
    cameraCanvas.width = cameraVideo.videoWidth;
    cameraCanvas.height = cameraVideo.videoHeight;
    cameraCanvas.getContext("2d").drawImage(cameraVideo, 0, 0);

    cameraCanvas.toBlob((blob) => {
        const file = new File([blob], "captured_math.jpg", { type: "image/jpeg" });
        const dataTransfer = new DataTransfer();
        dataTransfer.items.add(file);
        imageInput.files = dataTransfer.files;

        imageName.textContent = "📷 تم التقاط صورة من الكاميرا بنجاح";
        imagePreviewBox.classList.remove("hidden");
        stopCameraStream();
    }, "image/jpeg", 0.92);
});
// إدارة نافذة الإعدادات الشاملة
const PROVIDER_MODELS = {
    gemini: {
        needsKey: true,
        hint: "احصل على مفتاح الربط من موقع Google AI Studio (يبدأ بـ AIzaSy).",
        models: [
            { id: "gemini-4-argon", label: "Gemini 4 Argon (الأحدث والأقوى)" },
            { id: "gemini-3.1-pro", label: "Gemini 3.1 Pro (متقدم للتحليل الرياضي)" },
            { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (عالي الأداء)" },
            { id: "gemini-3.6-flash", label: "Gemini 3.6 Flash" },
            { id: "gemini-3.5-flash", label: "Gemini 3.5 Flash" },
            { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash Lite (الأسرع والأفضل للصور)" }
        ]
    },
    github: {
        needsKey: true,
        hint: "استخدم GitHub Personal Access Token من إعدادات حسابك في GitHub.",
        models: [
            { id: "openai/gpt-5", label: "GPT-5 (الجيل الجديد المتقدم عبر GitHub)" },
            { id: "openai/gpt-4.5", label: "GPT-4.5 (فائق الذكاء عبر GitHub)" },
            { id: "openai/gpt-4o", label: "GPT-4o (عبر GitHub)" },
            { id: "openai/o3", label: "OpenAI o3 (تفكير رياضي متقدم عبر GitHub)" },
            { id: "openai/o4-mini", label: "OpenAI o4-mini (تحليل استدلالي سريع عبر GitHub)" }
        ]
    },
    groq: {
        needsKey: true,
        hint: "احصل على مفتاح من https://groq.com (يبدأ بـ gsk_).",
        models: [
            { id: "llama-4-maverick-17b", label: "Llama 4 Maverick 17B (الأحدث للسرعة الفائقة)" },
            { id: "llama-4-scout", label: "Llama 4 Scout" },
            { id: "llama-3.3-70b-versatile", label: "Llama 3.3 70B Versatile (سريع جداً)" },
            { id: "deepseek-r1-distill-llama-70b", label: "DeepSeek R1 Distill Llama 70B (مخصص للمنطق والرياضيات)" },
            { id: "qwen-qwq-32b", label: "Qwen QwQ 32B (مخصص للرياضيات والمنطق)" }
        ]
    },
    openrouter: {
        needsKey: true,
        hint: "احصل على مفتاح من openrouter.ai (يدعم النماذج المتنوعة).",
        models: [
            { id: "deepseek/deepseek-r1", label: "DeepSeek R1 (ممتاز للرياضيات)" },
            { id: "google/gemini-4-argon", label: "Gemini 4 Argon (المتقدم)" },
            { id: "anthropic/claude-3.5-sonnet", label: "Claude 3.5 Sonnet" },
            { id: "openai/gpt-4o", label: "GPT-4o" }
        ]
    },
    ollama: {
        needsKey: false,
        hint: "يعمل محلياً على جهازك بدون إنترنت عبر برنامج Ollama.",
        models: [
            { id: "qwen2.5-math:7b", label: "Qwen 2.5 Math 7B (مخصص للرياضيات)" },
            { id: "llama3.1", label: "Llama 3.1" },
            { id: "deepseek-r1:8b", label: "DeepSeek R1 8B" }
        ]
    },
    openai: {
        needsKey: true,
        hint: "يتطلب مفتاح API من https://openai.com.",
        models: [
            { id: "gpt-5", label: "GPT-5 (الجيل الجديد)" },
            { id: "gpt-4o", label: "GPT-4o" },
            { id: "o3", label: "OpenAI o3 (تفكير رياضي)" },
            { id: "o4-mini", label: "OpenAI o4-mini" }
        ]
    },
    deepseek: {
        needsKey: true,
        hint: "يتطلب مفتاح API من https://deepseek.com.",
        models: [
            { id: "deepseek-reasoner", label: "DeepSeek R1 Reasoner (للرياضيات)" },
            { id: "deepseek-chat", label: "DeepSeek V3 Chat" }
        ]
    }
};

const settingsBtn = document.getElementById("settingsBtn");
const settingsModal = document.getElementById("settingsModal");
const closeSettingsBtn = document.getElementById("closeSettingsBtn");
const aiProviderSelect = document.getElementById("aiProviderSelect");
const apiKeySection = document.getElementById("apiKeySection");
const ollamaSection = document.getElementById("ollamaSection");
const modelSelectSection = document.getElementById("modelSelectSection");
const universalKeyInput = document.getElementById("universalKeyInput");
const universalModelSelect = document.getElementById("universalModelSelect");
const ollamaUrlInput = document.getElementById("ollamaUrlInput");
const providerHint = document.getElementById("providerHint");
const saveSettingsBtn = document.getElementById("saveSettingsBtn");
const setLightBtn = document.getElementById("setLightBtn");
const setDarkBtn = document.getElementById("setDarkBtn");

document.querySelectorAll(".m-tab").forEach(tab => {
    tab.addEventListener("click", () => {
        document.querySelectorAll(".m-tab").forEach(t => t.classList.remove("active"));
        document.querySelectorAll(".m-pane").forEach(p => p.classList.remove("active"));
        tab.classList.add("active");
        document.getElementById(`mpane-${tab.dataset.mtab}`).classList.add("active");
    });
});

function updateProviderUI(selectedModel = "") {
    const p = aiProviderSelect.value;
    if (p === "demo") {
        if (apiKeySection) apiKeySection.classList.add("hidden");
        if (ollamaSection) ollamaSection.classList.add("hidden");
        if (modelSelectSection) modelSelectSection.classList.add("hidden");
        return;
    }
    const info = PROVIDER_MODELS[p];
    if (!info) return;

    if (apiKeySection) apiKeySection.classList.toggle("hidden", !info.needsKey);
    if (ollamaSection) ollamaSection.classList.toggle("hidden", p !== "ollama");
    if (modelSelectSection) modelSelectSection.classList.remove("hidden");
    if (providerHint) providerHint.textContent = info.hint;

    if (universalModelSelect) {
        universalModelSelect.innerHTML = info.models.map(m => `<option value="${m.id}">${m.label}</option>`).join("");
        if (selectedModel && info.models.some(m => m.id === selectedModel)) {
            universalModelSelect.value = selectedModel;
        }
    }
}

aiProviderSelect.addEventListener("change", () => updateProviderUI());

settingsBtn.addEventListener("click", async () => {
    try {
        const res = await fetch("/api/settings");
        const cfg = await res.json();
        if (aiProviderSelect) aiProviderSelect.value = cfg.provider || "demo";
        if (ollamaUrlInput) ollamaUrlInput.value = cfg.ollama_url || "http://127.0.0.1:11434";
        const proxyEl = document.getElementById("proxyUrlInput");
        if (proxyEl) proxyEl.value = cfg.proxy_url || "";
        const badge = document.getElementById("keyStatusBadge");
        if (badge) badge.textContent = cfg.has_key ? "(مفتاح محفوظ ✅)" : "(غير مُدخل)";
        updateProviderUI(cfg.model_name);
    } catch (e) {}
    if (settingsModal) settingsModal.classList.remove("hidden");
});

closeSettingsBtn.addEventListener("click", () => { if (settingsModal) settingsModal.classList.add("hidden"); });

saveSettingsBtn.addEventListener("click", async () => {
    const payload = {
        provider: aiProviderSelect.value,
        api_key: universalKeyInput ? universalKeyInput.value : "",
        model_name: universalModelSelect ? universalModelSelect.value : "",
        ollama_url: ollamaUrlInput ? ollamaUrlInput.value : "",
        proxy_url: document.getElementById("proxyUrlInput") ? document.getElementById("proxyUrlInput").value : ""
    };
    const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    if (res.ok) {
        alert("✅ تم حفظ الإعدادات وتطبيقها بنجاح!");
        if (universalKeyInput) universalKeyInput.value = "";
        if (settingsModal) settingsModal.classList.add("hidden");
    }
});

setLightBtn.addEventListener("click", () => {
    document.documentElement.setAttribute("data-theme", "light");
    localStorage.setItem("sullam_theme", "light");
});

setDarkBtn.addEventListener("click", () => {
    document.documentElement.setAttribute("data-theme", "dark");
    localStorage.setItem("sullam_theme", "dark");
});
// زر اختبار الاتصال المباشر بالمزود
const testConnectionBtn = document.getElementById("testConnectionBtn");
const testResultBox = document.getElementById("testResultBox");

testConnectionBtn.addEventListener("click", async () => {
    testResultBox.classList.remove("hidden");
    testResultBox.style.background = "var(--bg-sub)";
    testResultBox.style.color = "var(--text-main)";
    testResultBox.style.border = "1px solid var(--border-color)";
    testResultBox.textContent = "⏳ جاري فحص المفتاح والاتصال بالخادم...";
    testConnectionBtn.disabled = true;

    try {
        const res = await fetch("/api/test-connection", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                provider: aiProviderSelect.value,
                api_key: universalKeyInput.value,
                model_name: universalModelSelect.value || "",
                ollama_url: ollamaUrlInput.value,
        proxy_url: document.getElementById("proxyUrlInput").value
            })
        });
        const data = await res.json();

        if (res.ok) {
            testResultBox.style.background = "var(--primary-soft)";
            testResultBox.style.color = "var(--primary)";
            testResultBox.style.border = "1.5px solid var(--primary)";
            testResultBox.textContent = data.message;
        } else {
            testResultBox.style.background = "rgba(220, 38, 38, 0.12)";
            testResultBox.style.color = "#ef4444";
            testResultBox.style.border = "1.5px solid #ef4444";
            testResultBox.textContent = data.detail;
        }
    } catch (err) {
        testResultBox.style.background = "rgba(220, 38, 38, 0.12)";
        testResultBox.style.color = "#ef4444";
        testResultBox.style.border = "1.5px solid #ef4444";
        testResultBox.textContent = "❌ تعذر الوصول إلى الخادم المحلي.";
    } finally {
        testConnectionBtn.disabled = false;
    }
});


// زر تشغيل وإيقاف VPN المدمج داخل الإعدادات
const toggleVpnBtn = document.getElementById("toggleVpnBtn");
const vpnStatusText = document.getElementById("vpnStatusText");

async function refreshVpnUI() {
    try {
        const res = await fetch("/api/vpn/status");
        const st = await res.json();
        if (st.active) {
            vpnStatusText.textContent = "الحالة: متصل ومفعّل 🟢";
            vpnStatusText.style.color = "var(--primary)";
            toggleVpnBtn.textContent = "🔴 إيقاف VPN";
            document.getElementById("proxyUrlInput").value = "socks5h://127.0.0.1:9050";
        } else {
            vpnStatusText.textContent = "الحالة: متوقف 🔴";
            vpnStatusText.style.color = "var(--text-muted)";
            toggleVpnBtn.textContent = "🟢 تشغيل VPN";
            document.getElementById("proxyUrlInput").value = "";
        }
    } catch (e) {}
}

settingsBtn.addEventListener("click", refreshVpnUI);

toggleVpnBtn.addEventListener("click", async () => {
    toggleVpnBtn.disabled = true;
    vpnStatusText.textContent = "⏳ جاري التبديل...";
    try {
        const res = await fetch("/api/vpn/toggle", { method: "POST" });
        const data = await res.json();
        await refreshVpnUI();
        alert(data.message);
    } catch (e) {
        alert("تعذر تبديل حالة VPN، تأكد من تثبيت خدمة tor.");
    } finally {
        toggleVpnBtn.disabled = false;
    }
});


// معاينة حية للكسور (بسط فوق مقام) أثناء الكتابة في مربع الإدخال
function updateLivePreview() {
    const liveBox = document.getElementById("liveMathPreview");
    if (!liveBox || !problemInput) return;
    const txt = problemInput.value.trim();
    if (!txt) {
        liveBox.style.display = "none";
        return;
    }
    liveBox.style.display = "block";
    liveBox.innerHTML = renderBookFractions(txt);
}
if (problemInput) {
    problemInput.addEventListener("input", updateLivePreview);
}
document.querySelectorAll(".sym-btn").forEach(btn => {
    btn.addEventListener("click", () => setTimeout(updateLivePreview, 25));
});


// --- محرك الكسور الأفقية الفوري (v10) للمعاينة وصفحة الجواب ---
function renderBookFractions(rawText) {
    if (!rawText) return "";
    let s = String(rawText);

    // قالب كسر موحد (بسط فوق خط أفقي وتحته مقام) يعمل بالتساوي مع 6/4 و 7/8 و x/3
    const makeFrac = (num, den) => `<span dir="ltr" style="display:inline-flex;flex-direction:column;align-items:center;vertical-align:middle;margin:2px 8px;line-height:1.15;font-weight:800;"><span style="border-bottom:2px solid currentColor;padding:0 7px 2px 7px;">${num.trim()}</span><span style="padding:2px 7px 0 7px;">${den.trim()}</span></span>`;

    // 1. تنظيف الرموز والشرطات المائلة
    s = s.replace(/\$\$|\$/g, "")
         .replace(/\\n|\n/g, "<br>")
         .replace(/\\?text\{([^{}]+)\}/g, "$1")
         .replace(/\\?div/g, " ÷ ")
         .replace(/\\?times|\\?cdot|\*/g, " × ")
         .replace(/\\?implies|\\?Rightarrow|\\?Longrightarrow/g, " ⇒ ")
         .replace(/\\?leq|\\?le(?![a-zA-Z])/g, " ≤ ")
         .replace(/\\?geq|\\?ge(?![a-zA-Z])/g, " ≥ ")
         .replace(/\\?neq/g, " ≠ ")
         .replace(/\\?infty/g, "∞")
         .replace(/\\?sqrt\{([^{}]+)\}/g, "√($1)")
         .replace(/\\/g, "");

    // 2. تحويل كسور الأقواس مثل ((4)*(3))/((5)*(5)) أو (6)/(4)
    s = s.replace(/\(\(([^()]+)\)\s*\/\s*\(([^()]+)\)\)\s*\/\s*\(\(([^()]+)\)\s*\/\s*\(([^()]+)\)\)/g, (_, a, b, c, d) => makeFrac(`${a}/${b}`, `${c}/${d}`));
    s = s.replace(/\(([^<>()]+(?:\([^<>()]+\)[^<>()]*)*)\)\s*\/\s*\(([^<>()]+(?:\([^<>()]+\)[^<>()]*)*)\)/g, (_, a, b) => makeFrac(a, b));

    // 3. تحويل كافة الكسور البسيطة والمركبة (مثل 6/4 و 7/8 و x/3) بنفس القالب الموحد
    s = s.replace(/(?<![<>a-zA-Z0-9\/="'])([a-zA-Z0-9\u0621-\u064A\^\(\)×÷ ]+?)\s*\/\s*([a-zA-Z0-9\u0621-\u064A\^\(\)×÷ ]+?)(?=[=,+\-،؛.<)\n]|$)/g, (_, a, b) => makeFrac(a, b));

    return s;
}

(function initLiveFracSystem() {
    const inp = document.getElementById("problemInput");
    const bar = document.getElementById("liveFracBar");
    const solArea = document.getElementById("solutionSection");

    function updateBar() {
        if (!inp || !bar) return;
        const v = inp.value.trim();
        if (!v) {
            bar.style.display = "none";
            return;
        }
        bar.style.display = "block";
        bar.innerHTML = "<span style='font-size:0.8rem;color:var(--text-muted);display:block;margin-bottom:4px;'>معاينة المسألة:</span>" + renderBookFractions(v);
    }

    if (inp) {
        inp.addEventListener("input", updateBar);
        document.querySelectorAll(".sym-btn").forEach(btn => {
            btn.addEventListener("click", () => setTimeout(updateBar, 30));
        });
    }

    // تطبيق التنسيق على الجواب فور ظهوره دون أي حلقات تجميد
    let isFormatting = false;
    const mo = new MutationObserver(() => {
        if (isFormatting) return;
        isFormatting = true;
        document.querySelectorAll(".step-math, .final-math, .problem-display, .practice-box, .step-reason, .a4-flow-math, .nouta-blue-math").forEach(el => {
            if (!el.dataset.fracDone) {
                el.innerHTML = renderBookFractions(el.innerHTML);
                el.dataset.fracDone = "1";
            }
        });
        setTimeout(() => { isFormatting = false; }, 120);
    });
    mo.observe(document.body, { childList: true, subtree: true });
})();


document.getElementById("clearAllBtn")?.addEventListener("click", () => {
    const inp = document.getElementById("problemInput");
    const bar = document.getElementById("liveFracBar");
    const sol = document.getElementById("solutionSection");
    if (inp) { inp.value = ""; inp.focus(); }
    if (bar) { bar.style.display = "none"; bar.innerHTML = ""; }
    if (sol) { sol.classList.add("hidden"); }
});
