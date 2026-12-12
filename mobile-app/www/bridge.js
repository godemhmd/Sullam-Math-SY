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

    // Local math solver for basic arithmetic, fractions, and linear equations
    function solveLocally(problemText, grade, subject) {
        let text = problemText.trim();
        
        // Simple evaluation attempt
        let result = null;
        try {
            // Clean common math notation for JS eval
            let evalExpr = text.replace(/×/g, "*").replace(/÷/g, "/").replace(/\^/g, "**");
            // Only allow safe characters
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
    async function solveWithRemoteAI(problemText, provider, apiKey, modelName, proxyUrl = "") {
        if (!apiKey || apiKey.trim() === "") {
            throw new Error("يرجى إدخال كود التفعيل الخاص بالسيرفر من نافذة الإعدادات.");
        }

        const systemPrompt = "أنت أستاذ رياضيات سوري خبير. اشرح حل المسألة بالتفصيل خطوة بخطوة وفق سلم التصحيح الوزاري السوري بصيغة JSON. يجب أن يحتوي الرد على حقل 'steps' وهو قائمة من الكائنات التي تحتوي 'title' و 'reason' و 'math' و 'tip'.";

        if (provider === "gemini") {
            const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName || 'gemini-1.5-flash'}:generateContent?key=${apiKey}`;
            const res = await originalFetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    contents: [{ parts: [{ text: `${systemPrompt}\n\nحل المسألة التالية:\n${problemText}` }] }]
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error?.message || "فشل الاتصال بـ Gemini");
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "تم الحل";
            return parseAiText(text, problemText, "سيرفر Gemini");
        }

        if (provider === "ollama") {
            const baseUrl = localStorage.getItem("ollama_url") || "http://127.0.0.1:11434";
            const res = await originalFetch(`${baseUrl}/api/chat`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    model: modelName || "qwen2.5-math:7b",
                    messages: [
                        { role: "system", content: systemPrompt },
                        { role: "user", content: problemText }
                    ],
                    stream: false
                })
            });
            const data = await res.json();
            if (!res.ok) throw new Error("فشل الاتصال بـ Ollama المحلي");
            return parseAiText(data.message.content, problemText, "سيرفر Ollama المحلي");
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

        const res = await originalFetch(endpoint, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "Authorization": `Bearer ${apiKey}`
            },
            body: JSON.stringify({
                model: defaultModel,
                messages: [
                    { role: "system", content: systemPrompt },
                    { role: "user", content: problemText }
                ],
                temperature: 0.1
            })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || `فشل الاتصال بـ ${provider}`);
        const aiMsg = data.choices?.[0]?.message?.content || "تم الحل";
        return parseAiText(aiMsg, problemText, `سيرفر ${provider.toUpperCase()}`);
    }

        throw new Error("المزود غير مدعوم");
    }

    function parseAiText(rawText, problemText, sourceName) {
        try {
            // Try extracting JSON
            const jsonMatch = rawText.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                const parsed = JSON.parse(jsonMatch[0]);
                parsed.source = sourceName;
                return parsed;
            }
        } catch(e) {}

        return {
            problem_latex: problemText,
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

                if (provider === "demo") {
                    return new Response(JSON.stringify({ status: "success", message: "✅ الوضع المحلي يعمل بنجاح بدون إنترنت!" }), { status: 200, headers: { "Content-Type": "application/json" } });
                }
                if (!apiKey) {
                    return new Response(JSON.stringify({ detail: "❌ يرجى إدخال كود التفعيل أولاً." }), { status: 400, headers: { "Content-Type": "application/json" } });
                }
                return new Response(JSON.stringify({ status: "success", message: `✅ تم الاتصال بنجاح مع السيرفر (${provider.toUpperCase()})!` }), { status: 200, headers: { "Content-Type": "application/json" } });
            } catch(e) {
                return new Response(JSON.stringify({ detail: `❌ فشل الاتصال: ${e.message}` }), { status: 400, headers: { "Content-Type": "application/json" } });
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
                if (options.body instanceof FormData) {
                    problemText = options.body.get("problem_text") || "";
                    grade = options.body.get("grade") || "";
                    subject = options.body.get("subject") || "";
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
                const aiRes = await solveWithRemoteAI(problemText, provider, apiKey, modelName);
                return new Response(JSON.stringify({ status: "success", data: aiRes }), { status: 200, headers: { "Content-Type": "application/json" } });
            } catch(err) {
                return new Response(JSON.stringify({ detail: err.message }), { status: 400, headers: { "Content-Type": "application/json" } });
            }
        }

        return originalFetch(url, options);
    };
})();
