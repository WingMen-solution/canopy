import { useEffect, useState } from "react";
import { api, type Post } from "../api";
import { useAuth } from "../auth";
import { Avatar, Button, Card, EmptyState, ErrorMsg, ScreenTitle } from "../components";

export function FeedScreen() {
  const { refresh } = useAuth();
  const [posts, setPosts] = useState<Post[]>([]);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => api<Post[]>("/posts/feed").then(setPosts).catch(() => {});
  useEffect(() => {
    load();
  }, []);

  async function createPost() {
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api("/posts", { method: "POST", body: { body } });
      setBody("");
      await Promise.all([load(), refresh()]); // refresh: balance changed
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function like(post: Post) {
    setPosts((ps) => ps.map((p) => (p.id === post.id ? { ...p, likes: p.likes + 1 } : p)));
    await api(`/posts/${post.id}/like`, { method: "POST" }).catch(() => {});
  }

  return (
    <div>
      <ScreenTitle>Feed</ScreenTitle>
      <Card className="mb-4">
        <textarea
          className="w-full resize-none rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-2 text-sm placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          rows={3}
          placeholder="Share something… (+20 points)"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <ErrorMsg error={error} />
        <div className="mt-2 flex justify-end">
          <Button onClick={createPost} disabled={busy || !body.trim()}>
            Post
          </Button>
        </div>
      </Card>

      {posts.length === 0 && <EmptyState>No posts yet. Connect with people or post something!</EmptyState>}
      <div className="space-y-3">
        {posts.map((post) => (
          <Card key={post.id}>
            <div className="mb-2 flex items-center gap-3">
              <Avatar user={post.author} size={36} />
              <div>
                <p className="text-sm font-semibold">{post.author.name}</p>
                <p className="text-xs text-slate-500">{new Date(post.createdAt).toLocaleString()}</p>
              </div>
            </div>
            <p className="whitespace-pre-wrap text-sm text-slate-200">{post.body}</p>
            <button
              className="mt-3 text-sm text-slate-400 hover:text-emerald-400"
              onClick={() => like(post)}
            >
              ♥ {post.likes}
            </button>
          </Card>
        ))}
      </div>
    </div>
  );
}
