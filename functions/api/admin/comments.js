export async function onRequest(context) {
    const { request, env } = context;

    const password = request.headers.get('X-Admin-Password');
    if (!env.ADMIN_PASSWORD || password !== env.ADMIN_PASSWORD) {
        return json({ error: 'Unauthorized' }, 401);
    }

    if (request.method === 'GET') {
        try {
            const columns = await env.DB.prepare("PRAGMA table_info(comments)").all();
            if (!(columns.results || []).some(column => column.name === 'email')) {
                await env.DB.prepare("ALTER TABLE comments ADD COLUMN email TEXT").run();
            }
            const { searchParams } = new URL(request.url);
            const status = searchParams.get('status') || 'pending';
            const slug = searchParams.get('slug');
            let query = "SELECT id, post_slug, author, email, body, created_at, status FROM comments WHERE status = ? AND deleted_at IS NULL";
            const params = [status];
            if (slug) {
                query += " AND post_slug = ?";
                params.push(slug);
            }
            query += " ORDER BY created_at DESC";
            const { results } = await env.DB.prepare(query).bind(...params).all();
            return json(results);
        } catch (e) {
            return json({ error: 'تعذر جلب التعليقات الإدارية' }, 500);
        }
    }

    if (request.method === 'PUT') {
        try {
            const body = await request.json();
            const { id, status } = body;
            if (!id || !status) return json({ error: 'id and status are required' }, 400);
            if (!['approved', 'spam', 'pending'].includes(status)) return json({ error: 'Invalid status' }, 400);
            await env.DB.prepare("UPDATE comments SET status = ? WHERE id = ?").bind(status, id).run();
            return json({ message: 'Comment updated successfully' });
        } catch (e) {
            return json({ error: 'تعذر تحديث التعليق' }, 500);
        }
    }

    if (request.method === 'DELETE') {
        try {
            const { searchParams } = new URL(request.url);
            const id = searchParams.get('id');
            if (!id) return json({ error: 'id is required' }, 400);
            await env.DB.prepare("UPDATE comments SET deleted_at = strftime('%s', 'now') WHERE id = ?").bind(id).run();
            return json({ message: 'Comment deleted successfully' });
        } catch (e) {
            return json({ error: 'تعذر حذف التعليق' }, 500);
        }
    }
    return json({ error: 'Method not allowed' }, 405);
}

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }
    });
}
