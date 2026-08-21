addEventListener("fetch", (event) => {
    event.respondWith(
        handleRequest(event.request).catch(
            (err) => new Response(err.stack, { 
                status: 500,
                headers: { "Access-Control-Allow-Origin": "*" } 
            })
        )
    );
});

const UPSTREAM_TIMEOUT_MS = 60000;

function withTimeout(promise, timeoutMs, label) {
    let timer;
    return new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
        promise.then(
            (value) => { clearTimeout(timer); resolve(value); },
            (error) => { clearTimeout(timer); reject(error); }
        );
    });
}

function timeoutResponse(error) {
    return new Response(JSON.stringify({ error: error.message || "Roblox upstream timed out" }), {
        status: 504,
        headers: {
            "Access-Control-Allow-Origin": "*",
            "Content-Type": "application/json",
        },
    });
}

async function handleRequest(request) {
    if (request.method === "OPTIONS") {
        return new Response(null, {
            status: 204,
            headers: {
                "Access-Control-Allow-Origin": "*",
                "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
                "Access-Control-Allow-Headers": "Content-Type, x-api-key, authorization",
                "Access-Control-Max-Age": "86400",
            },
        });
    }

    const url = new URL(request.url);

    if (!url.pathname.startsWith('/assets/')) {
        return new Response("Invalid proxy route", { 
            status: 400,
            headers: { "Access-Control-Allow-Origin": "*" }
        });
    }

    const targetUrl = "https://apis.roblox.com" + url.pathname + url.search;

    const proxyHeaders = new Headers(request.headers);
    proxyHeaders.delete("Host");
    proxyHeaders.delete("Referer");
    proxyHeaders.delete("Origin");
    proxyHeaders.delete("CF-Connecting-IP");

    let robloxResponse;
    try {
        robloxResponse = await withTimeout(
            fetch(targetUrl, {
                method: request.method,
                headers: proxyHeaders,
                body: request.method !== "GET" && request.method !== "HEAD" ? request.body : null,
            }),
            UPSTREAM_TIMEOUT_MS,
            "Roblox upstream request"
        );
    } catch (err) {
        return timeoutResponse(err);
    }

    const responseHeaders = new Headers();
    
    const essentialHeaders = ["content-type", "content-length", "retry-after", "x-roblox-edge"];
    robloxResponse.headers.forEach((value, key) => {
        if (essentialHeaders.includes(key.toLowerCase())) {
            responseHeaders.set(key, value);
        }
    });

    responseHeaders.set("Access-Control-Allow-Origin", "*");
    responseHeaders.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    responseHeaders.set("Access-Control-Allow-Headers", "Content-Type, x-api-key, authorization");

    let responseBody;
    try {
        responseBody = await withTimeout(
            robloxResponse.arrayBuffer(),
            UPSTREAM_TIMEOUT_MS,
            "Roblox upstream response body"
        );
    } catch (err) {
        return timeoutResponse(err);
    }

    return new Response(responseBody, {
        status: robloxResponse.status,
        headers: responseHeaders,
    });
}
