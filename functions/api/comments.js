export async function onRequest(context) {
    const { request, env } = context;
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = ['https://mishkat-new.pages.dev', 'https://mishkat.cc.cd'];
    const corsOrigin = allowedOrigins.includes(origin) ? origin : '';

    if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders(corsOrigin) });
    }

    if (request.method === 'GET') {
        try {
            const { searchParams } = new URL(request.url);
            const slug = String(searchParams.get('slug') || '').trim();
            if (!slug) return json({ error: 'slug required' }, 400, corsOrigin);
            const { results } = await env.DB.prepare(
                "SELECT id, author, body, created_at FROM comments WHERE post_slug = ? AND status = 'approved' AND deleted_at IS NULL ORDER BY created_at DESC"
            ).bind(slug).all();
            return json(results, 200, corsOrigin);
        } catch (e) {
            return json({ error: 'تعذر جلب التعليقات من قاعدة البيانات' }, 500, corsOrigin);
        }
    }

    if (request.method === 'POST') {
        try {
            const data = await request.json();
            const { post_slug, author, email, body: text, website } = data || {};
            if (String(website || '').trim()) return json({ message: 'ok' }, 201, corsOrigin);
            const slug = String(post_slug || '').trim();
            const name = String(author || '').trim();
            const address = String(email || '').trim().toLowerCase();
            const message = String(text || '').trim();
            if (!slug || !name || !address || !message) return json({ error: 'يرجى إكمال جميع الحقول المطلوبة' }, 400, corsOrigin);
            if (name.length > 60 || address.length > 254 || message.length > 500) return json({ error: 'تجاوز أحد الحقول الحد المسموح' }, 400, corsOrigin);
            if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]{2,}$/.test(address)) return json({ error: 'صيغة البريد الإلكتروني غير صحيحة' }, 400, corsOrigin);

            // إضافة عمود البريد تلقائياً لقواعد البيانات القديمة، دون كشفه في واجهة الزوار.
            const columns = await env.DB.prepare("PRAGMA table_info(comments)").all();
            if (!(columns.results || []).some(column => column.name === 'email')) {
                try {
                    await env.DB.prepare("ALTER TABLE comments ADD COLUMN email TEXT").run();
                } catch (migrationError) {
                    const refreshed = await env.DB.prepare("PRAGMA table_info(comments)").all();
                    if (!(refreshed.results || []).some(column => column.name === 'email')) throw migrationError;
                }
            }

            await env.DB.prepare(
                "INSERT INTO comments (post_slug, author, email, body, status) VALUES (?, ?, ?, ?, 'pending')"
            ).bind(slug, name, address, message.replace(/<\\/?[a-z][^>]*>/gi, '')).run();
            return json({ message: 'ok' }, 201, corsOrigin);
        } catch (e) {
            return json({ error: 'تعذر حفظ التعليق حالياً. يرجى المحاولة لاحقاً.' }, 500, corsOrigin);
        }
    }
    return json({ error: 'method not allowed' }, 405, corsOrigin);
}

function corsHeaders(origin = '') {
    const headers = {
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Accept',
        'Vary': 'Origin',
        'Cache-Control': 'no-store'
    };
    if (origin) headers['Access-Control-Allow-Origin'] = origin;
    return headers;
}

function json(data, status = 200, origin = '') {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(origin) }
    });
}
