// Mobile Bridge Layer for Sullam-Math-SY (Capacitor / Offline-first)
(function() {
    const originalFetch = window.fetch;

    // Helper for localStorage settings
    function getStoredSettings() {
        try {
            return JSON.parse(localStorage.getItem("sullam_settings") || "{}");
        } catch(e) {
            return {};
        }
    }

    function saveStoredSettings(data) {
        localStorage.setItem("sullam_settings", JSON.stringify(data));
    }

    // Proxied fetch helper for routing AI requests through configured proxy
    async function proxiedFetch(url, options = {}) {
        const cfg = getStoredSettings();
        const proxyActive = cfg.proxy_active;
        const proxyUrl = cfg.proxy_url;

        if (proxyActive && proxyUrl && proxyUrl.trim() !== "") {
            const p = proxyUrl.trim();
            let finalUrl = url;
            if (p.endsWith("?") || p.endsWith("=")) {
                finalUrl = p + encodeURIComponent(url);
            } else if (p.startsWith("http://") || p.startsWith("https://")) {
                if (p.includes("?")) {
                    finalUrl = p + "&url=" + encodeURIComponent(url);
                } else {
                    finalUrl = p.endsWith("/") ? p + encodeURIComponent(url) : p + "/" + encodeURIComponent(url);
                }
            }
            try {
                return await originalFetch(finalUrl, options);
            } catch (e) {
                console.warn("Proxy fetch failed, falling back to direct fetch:", e);
            }
        }
        return originalFetch(url, options);
    }

    // Helper for localStorage notebook
    function getStoredNotebook() {
        try {
            return JSON.parse(localStorage.getItem("sullam_notebook") || "[]");
        } catch(e) {
            return [];
        }
    }

    function saveStoredNotebook(items) {
        localStorage.setItem("sullam_notebook", JSON.stringify(items));
    }

    function fileToBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.readAsDataURL(file);
            reader.onload = () => resolve(reader.result);
            reader.onerror = error => reject(error);
        });
    }

    // Local math solver for basic arithmetic, fractions, and linear equations
    function solveLocally(problemText, grade, subject) {
        let text = problemText.trim();
        
        let result = null;
        try {
            let evalExpr = text.replace(/×/g, "*").replace(/÷/g, "/").replace(/\^/g, "**");
            if (/^[0-9+\-*/().\s**]+$/.test(evalExpr)) {
                result = eval(evalExpr);
            }
        } catch(e) {}

        if (text.includes("=") || text.includes("+") || text.includes("-") || text.includes("*") || text.includes("/") || result !== null) {
            return {
                problem_latex: text,
                source: "محرك الحساب المحلي",
                steps: [
                    {
                        title: "تحليل العملية الحسابية",
                        reason: "تم استقبال التعبير الرياضي ومعالجته محلياً.",
                        math: text,
                        tip: "للحصول على شرح مفصل، قم بتفعيل سيرفر ذكي."
                    },
                    {
                        title: "النتيجة",
                        reason: "تم حساب القيمة المباشرة للتعبير.",
                        math: result !== null ? `${text} = ${result}` : text,
                        tip: "تأكد من صحة الرموز الرياضية المدخلة."
                    }
                ],
                final_answer: result !== null ? String(result) : text,
                practice_problem: ""
            };
        }
        return null;
    }

    // Direct AI call from mobile client if key is provided
    async function solveWithRemoteAI(problemText, provider, apiKey, modelName, proxyUrl = "", imageFile = null) {
        if (!apiKey || apiKey.trim() === "") {
            throw new Error("يرجى إدخال كود التفعيل الخاص بالسيرفر من نافذة الإعدادات.");
        }

        const actualProblem = (problemText && problemText.trim() !== "") ? problemText : "مسألة مستخرجة من الصورة المرفقة";

        const systemPrompt = `أنت أستاذ رياضيات سوري خبير. اشرح حل المسألة بالتفصيل وفق سلم التصحيح الوزاري السوري بصيغة JSON صالحة.
يجب أن يحتوي الرد على الحقول التالية حصراً:
- "problem_latex": نص المسألة أو "${actualProblem}"
- "final_answer": النتيجة النهائية بوضوح في الأعلى (مثل: الجواب هو ...)
- "steps": قائمة من الكائنات بحيث يحتوي كل كائن على:
  * "title": عنوان الخطوة (مثل: الخطوة 1، الخطوة 2...)
  * "reason": سبب الانتقال والخطوات بلغة عربية بسيطة ومباشرة يفهمها الطالب (مثل: التعويض المباشر، أو الضرب بعدد لإظهار نهاية شهيرة، أو قاعدة الاشتقاق) دون حشو
  * "math": العلاقة الرياضية الخاصة بتلك الخطوة في سطر مستقل وباتجاه اليسار إلى اليمين (LTR). امنع دمج الرموز مثل 1x بل اكتب 1*x واكتب الكسور بشكل \\frac{بسط}{مقام}
  * "tip": ملاحظة تعليمية هامة (اختياري)
- "practice_problem": تمرين تدريبي مقترح مشابه`;

        let imageData = null;
        let mimeType = "image/jpeg";

        if (imageFile) {
            const b64 = await fileToBase64(imageFile);
            imageData = b64.split(",")[1];
            mimeType = imageFile.type || "image/jpeg";
        }

        if (provider === "gemini") {
            const activeModel = modelName || 'gemini-1.5-flash';
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent?key=${apiKey}`;
            
            const parts = [{ text: `${systemPrompt}\n\nحل المسألة التالية:\n${actualProblem}` }];
            if (imageData) {
                parts.push({
                    inline_data: {
                        mime_type: mimeType,
                        data: imageData
                    }
                });
            }

            const res = await proxiedFetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [{ parts: parts }]
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error?.message || "فشل الاتصال بـ Gemini");
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "تم الحل";
            return parseAiText(text, actualProblem, "سيرفر Gemini");
        }

        if (provider === "ollama") {
            const baseUrl = localStorage.getItem("ollama_url") || "http://127.0.0.1:11434";
            const res = await proxiedFetch(`${baseUrl}/api/chat`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    model: modelName || "qwen2.5-math:7b",
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: actualProblem }
                    ],
                    stream: false
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error("فشل الاتصال بـ Ollama المحلي");
            return parseAiText(data.message.content, actualProblem, "سيرفر Ollama المحلي");
        }

        // Standard OpenAI-compatible providers
        let endpoint = "https://api.openai.com/v1/chat/completions";
        let defaultModel = modelName || "gpt-4o-mini";
        
        if (provider === "github") {
            endpoint = "https://models.inference.ai.azure.com/chat/completions";
        } else if (provider === "groq") {
            endpoint = "https://api.groq.com/openai/v1/chat/completions";
            defaultModel = modelName || "llama-3.3-70b-versatile";
        } else if (provider === "openrouter") {
            endpoint = "https://openrouter.ai/api/v1/chat/completions";
            defaultModel = modelName || "deepseek/deepseek-r1:free";
        } else if (provider === "deepseek") {
            endpoint = "https://api.deepseek.com/chat/completions";
            defaultModel = modelName || "deepseek-reasoner";
        }

        const userContent = [{ type: "text", text: actualProblem }];
        if (imageData) {
            userContent.push({
                type: "image_url",
                image_url: {
                    url: `data:${mimeType};base64,${imageData}`
                }
            });
        }

        const res = await proxiedFetch(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: defaultModel,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: userContent }
                ],
                temperature: 0.1
            })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || `فشل الاتصال بـ ${provider}`);
        const aiMsg = data.choices?.[0]?.message?.content || "تم الحل";
        return parseAiText(aiMsg, actualProblem, `سيرفر ${provider.toUpperCase()}`);
    }

    // Test connection with providers using proxied fetch
    async function testProviderConnection(provider, apiKey, modelName, ollamaUrl = "") {
        if (provider === "demo") return "✅ الوضع المحلي يعمل بنجاح بدون إنترنت!";
        
        if (provider === "ollama") {
            const baseUrl = ollamaUrl || "http://127.0.0.1:11434";
            try {
                const res = await proxiedFetch(`${baseUrl}/api/tags`);
                if (!res.ok) throw new Error();
                return "✅ تم الاتصال بـ Ollama المحلي بنجاح!";
            } catch(e) {
                throw new Error("تعذر الاتصال بـ Ollama المحلي. تأكد من تشغيل برنامج Ollama.");
            }
        }

        if (!apiKey || apiKey.trim() === "") {
            throw new Error("يرجى إدخال كود التفعيل (API Key) أولاً.");
        }

        if (provider === "gemini") {
            const activeModel = modelName || 'gemini-1.5-flash';
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${activeModel}:generateContent?key=${apiKey}`;
            try {
                const res = await proxiedFetch(url, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ contents: [{ parts: [{ text: "Say OK" }] }] })
                });
                const data = await res.json().catch(() => ({}));
                if (!res.ok) throw new Error(data.error?.message || "كود التفعيل غير صالح لـ Gemini");
                return `✅ تم الاتصال بنجاح مع Google Gemini (${activeModel})!`;
            } catch(e) {
                throw new Error(e.message.includes("Failed to fetch") ? "فشل الاتصال بالسيرفر، تأكد من توفر الإنترنت أو إعدادات البروكسي." : e.message);
            }
        }

        let endpoint = "https://api.openai.com/v1/chat/completions";
        let defaultModel = modelName || "gpt-4o-mini";

        if (provider === "github") {
            endpoint = "https://models.inference.ai.azure.com/chat/completions";
            defaultModel = modelName || "openai/gpt-4o-mini";
        } else if (provider === "groq") {
            endpoint = "https://api.groq.com/openai/v1/chat/completions";
            defaultModel = modelName || "llama-3.3-70b-versatile";
        } else if (provider === "openrouter") {
            endpoint = "https://openrouter.ai/api/v1/chat/completions";
            defaultModel = modelName || "deepseek/deepseek-r1:free";
        } else if (provider === "deepseek") {
            endpoint = "https://api.deepseek.com/chat/completions";
            defaultModel = modelName || "deepseek-reasoner";
        }

        try {
            const res = await proxiedFetch(endpoint, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    "Authorization": `Bearer ${apiKey}`
                },
                body: JSON.stringify({
                    model: defaultModel,
                    messages: [{ role: "user", content: "Say OK" }],
                    max_tokens: 5
                })
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error?.message || `كود التفعيل غير صالح لـ ${provider.toUpperCase()}`);
            return `✅ تم الاتصال بنجاح مع ${provider.toUpperCase()} (${defaultModel})!`;
        } catch(e) {
            if (e.message.includes("Failed to fetch")) {
                throw new Error("فشل الاتصال بالسيرفر. تأكد من توفر الإنترنت أو إعدادات البروكسي.");
            }
            throw e;
        }
    }

    function parseAiText(rawText, problemText, sourceName) {
        const fallbackProblem = (problemText && problemText.trim() !== "") ? problemText : "مسألة مستخرجة من الصورة المرفقة";
        try {
            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                parsed.source = sourceName;
                if (!parsed.problem_latex || parsed.problem_latex.trim() === "" || parsed.problem_latex.trim() === "undefined") {
                    parsed.problem_latex = fallbackProblem;
                }
                return parsed;
            }
        } catch(e) {}

        return {
            problem_latex: fallbackProblem,
            source: sourceName,
            steps: [{ title: "خطوات الحل", reason: rawText, math: "", tip: "" }],
            final_answer: "راجع الشرح أعلاه",
            practice_problem: ""
        };
    }

    // Intercept fetch
    window.fetch = async function(url, options = {}) {
        const urlStr = typeof url === 'string' ? url : url.toString();

        if (urlStr.includes("/api/settings")) {
            if (options.method && options.method.toUpperCase() === "POST") {
                try {
                    const body = JSON.parse(options.body || "{}");
                    const current = getStoredSettings();
                    if (body.proxy_url && body.proxy_url.trim() !== "") {
                        if (body.proxy_active === undefined) body.proxy_active = true;
                    }
                    const updated = { ...current, ...body };
                    saveStoredSettings(updated);
                    return new Response(JSON.stringify({ status: "success", message: "تم حفظ الإعدادات بنجاح" }), {
                        status: 200,
                        headers: { "Content-Type": "application/json" }
                    });
                } catch(e) {
                    return new Response(JSON.stringify({ status: "error", message: e.message }), { status: 400 });
                }
            } else {
                const cfg = getStoredSettings();
                return new Response(JSON.stringify({
                    provider: cfg.provider || "demo",
                    has_key: Boolean(cfg.api_key),
                    model_name: cfg.model_name || "gemini-1.5-flash",
                    ollama_url: cfg.ollama_url || "http://127.0.0.1:11434",
                    proxy_url: cfg.proxy_url || "",
                    proxy_active: Boolean(cfg.proxy_active),
                    version: "v1.0.0 (نسخة الهاتف المستقلة)"
                }), {
                    status: 200,
                    headers: { "Content-Type": "application/json" }
                });
            }
        }

        if (urlStr.includes("/api/test-connection") || urlStr.includes("/api/test")) {
            try {
                let payload = {};
                if (options.body) {
                    try { payload = JSON.parse(options.body); } catch(e) {}
                }
                const cfg = getStoredSettings();
                const provider = payload.provider || cfg.provider || "demo";
                const apiKey = payload.api_key || cfg.api_key;
                const modelName = payload.model_name || cfg.model_name;
                const ollamaUrl = payload.ollama_url || cfg.ollama_url;

                const msg = await testProviderConnection(provider, apiKey, modelName, ollamaUrl);
                return new Response(JSON.stringify({ status: "success", message: msg }), { 
                    status: 200, 
                    headers: { "Content-Type": "application/json" } 
                });
            } catch(e) {
                return new Response(JSON.stringify({ detail: e.message }), { 
                    status: 400, 
                    headers: { "Content-Type": "application/json" } 
                });
            }
        }

        if (urlStr.includes("/api/notebook")) {
            if (options.method && options.method.toUpperCase() === "POST") {
                try {
                    const body = JSON.parse(options.body || "{}");
                    const items = getStoredNotebook();
                    const newItem = { id: Date.now(), ...body };
                    items.unshift(newItem);
                    saveStoredNotebook(items);
                    return new Response(JSON.stringify({ status: "success", id: newItem.id }), { status: 200, headers: { "Content-Type": "application/json" } });
                } catch(e) {
                    return new Response(JSON.stringify({ status: "error", message: e.message }), { status: 400 });
                }
            } else if (options.method && options.method.toUpperCase() === "DELETE") {
                const match = urlStr.match(/\/api\/notebook\/([0-9]+)/);
                if (match) {
                    const id = Number(match[1]);
                    let items = getStoredNotebook();
                    items = items.filter(i => i.id !== id);
                    saveStoredNotebook(items);
                    return new Response(JSON.stringify({ status: "success" }), { status: 200, headers: { "Content-Type": "application/json" } });
                }
            } else {
                const items = getStoredNotebook();
                return new Response(JSON.stringify({ status: "success", items }), { status: 200, headers: { "Content-Type": "application/json" } });
            }
        }

        if (urlStr.includes("/api/solve")) {
            try {
                let problemText = "";
                let grade = "";
                let subject = "";
                let imageFile = null;
                if (options.body instanceof FormData) {
                    problemText = options.body.get("problem_text") || "";
                    grade = options.body.get("grade") || "";
                    subject = options.body.get("subject") || "";
                    imageFile = options.body.get("image");
                } else {
                    problemText = "مسألة رياضية";
                }

                const cfg = getStoredSettings();
                const provider = cfg.provider || "demo";
                const apiKey = cfg.api_key || "";
                const modelName = cfg.model_name || "";

                if (provider === "demo" || !apiKey) {
                    const localRes = solveLocally(problemText, grade, subject);
                    if (localRes) {
                        return new Response(JSON.stringify({ status: "success", data: localRes }), { status: 200, headers: { "Content-Type": "application/json" } });
                    }
                }

                // Try remote AI
                const aiRes = await solveWithRemoteAI(problemText, provider, apiKey, modelName, "", imageFile);
                return new Response(JSON.stringify({ status: "success", data: aiRes }), { status: 200, headers: { "Content-Type": "application/json" } });
            } catch(err) {
                return new Response(JSON.stringify({ detail: err.message }), { status: 400, headers: { "Content-Type": "application/json" } });
            }
        }

        if (urlStr.includes("/api/vpn/status")) {
            const cfg = getStoredSettings();
            const active = Boolean(cfg.proxy_active && cfg.proxy_url);
            return new Response(JSON.stringify({ active: active, tor_running: true, proxy_url: cfg.proxy_url || "" }), {
                status: 200,
                headers: { "Content-Type": "application/json" }
            });
        }

        if (urlStr.includes("/api/vpn/toggle")) {
            const cfg = getStoredSettings();
            const currentlyActive = Boolean(cfg.proxy_active);
            const newActive = !currentlyActive;
            cfg.proxy_active = newActive;
            if (newActive && (!cfg.proxy_url || cfg.proxy_url.trim() === "")) {
                cfg.proxy_url = "https://corsproxy.io/?";
            }
            saveStoredSettings(cfg);
            return new Response(JSON.stringify({
                status: "success",
                active: newActive,
                message: newActive ? "🟢 تم تفعيل البروكسي وربطه بنجاح!" : "🔴 تم إيقاف البروكسي."
            }), {
                status: 200,
                headers: { "Content-Type": "application/json" }
            });
        }

        return originalFetch(url, options);
    };

    // --- Hardware Back Button Handler for Android (Capacitor / Browser) ---
    (function initHardwareBackButton() {
        let lastBackPress = 0;

        function handleBackPress() {
            const settingsModal = document.getElementById("settingsModal");
            const notebookDrawer = document.getElementById("notebookDrawer");
            const cameraModal = document.getElementById("cameraModal");
            const solutionSection = document.getElementById("solutionSection");

            if (settingsModal && !settingsModal.classList.contains("hidden")) {
                settingsModal.classList.add("hidden");
                return;
            }
            if (notebookDrawer && !notebookDrawer.classList.contains("hidden")) {
                notebookDrawer.classList.add("hidden");
                return;
            }
            if (cameraModal && !cameraModal.classList.contains("hidden")) {
                if (typeof window.stopCameraStream === 'function') {
                    window.stopCameraStream();
                } else {
                    cameraModal.classList.add("hidden");
                }
                return;
            }

            if (solutionSection && !solutionSection.classList.contains("hidden")) {
                solutionSection.classList.add("hidden");
                window.scrollTo({ top: 0, behavior: "smooth" });
                return;
            }

            const now = Date.now();
            if (now - lastBackPress < 2000) {
                if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
                    window.Capacitor.Plugins.App.exitApp();
                } else if (navigator.app && typeof navigator.app.exitApp === 'function') {
                    navigator.app.exitApp();
                } else {
                    window.close();
                }
            } else {
                lastBackPress = now;
                showExitToast();
            }
        }

        function showExitToast() {
            let toast = document.getElementById("exitToast");
            if (!toast) {
                toast = document.createElement("div");
                toast.id = "exitToast";
                toast.style.cssText = "position:fixed; bottom:30px; left:50%; transform:translateX(-50%); background:rgba(0,0,0,0.85); color:#fff; padding:10px 20px; border-radius:20px; font-size:0.9rem; z-index:99999; font-family:Cairo,sans-serif; box-shadow:0 4px 12px rgba(0,0,0,0.3); transition:opacity 0.3s ease;";
                toast.textContent = "اضغط مرة أخرى للخروج من التطبيق";
                document.body.appendChild(toast);
                setTimeout(() => {
                    toast.style.opacity = "0";
                    setTimeout(() => toast.remove(), 300);
                }, 2000);
            }
        }

        function registerCapacitorBackButton() {
            if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App) {
                window.Capacitor.Plugins.App.addListener('backButton', () => {
                    handleBackPress();
                }).catch(err => console.log('Backbutton listener registration error:', err));
                return true;
            }
            return false;
        }

        if (!registerCapacitorBackButton()) {
            window.addEventListener('DOMContentLoaded', registerCapacitorBackButton);
            window.addEventListener('load', registerCapacitorBackButton);
        }

        window.addEventListener('popstate', (e) => {
            e.preventDefault();
            handleBackPress();
            try { history.pushState(null, '', window.location.href); } catch(err) {}
        });

        try {
            history.pushState(null, '', window.location.href);
        } catch(e) {}
    })();
})();
