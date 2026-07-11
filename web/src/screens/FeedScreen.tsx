import { useEffect, useState } from "react";
import { api, type Comment, type Post } from "../api";
import { useAuth } from "../auth";
import {
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorMsg,
  ScreenTitle,
  SkeletonCard,
  timeAgo,
  useToast,
} from "../components";

function Comments({ post }: { post: Post }) {
  const [comments, setComments] = useState<Comment[] | null>(null);
  const [body, setBody] = useState("");
  const toast = useToast();

  useEffect(() => {
    api<Comment[]>(`/posts/${post.id}/comments`).then(setComments).catch(() => setComments([]));
  }, [post.id]);

  async function submit() {
    if (!body.trim()) return;
    try {
      const comment = await api<Comment>(`/posts/${post.id}/comments`, {
        method: "POST",
        body: { body },
      });
      setComments((cs) => [...(cs ?? []), comment]);
      setBody("");
    } catch (err) {
      toast((err as Error).message, "error");
    }
  }

  return (
    <div className="mt-3 space-y-2 border-t border-slate-700/60 pt-3">
      {comments?.map((c) => (
        <div key={c.id} className="flex items-start gap-2">
          <Avatar user={c.author} size={24} />
          <div className="min-w-0 flex-1 rounded-xl bg-slate-900/60 px-3 py-1.5">
            <p className="text-xs font-semibold text-slate-300">
              {c.author.name} <span className="font-normal text-slate-500">· {timeAgo(c.createdAt)}</span>
            </p>
            <p className="text-sm text-slate-200">{c.body}</p>
          </div>
        </div>
      ))}
      <div className="flex gap-2">
        <input
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-900/60 px-3 py-1.5 text-sm placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
          placeholder="Add a comment…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
        />
        <Button className="px-3 py-1.5" onClick={submit} disabled={!body.trim()}>
          ↑
        </Button>
      </div>
    </div>
  );
}

export function FeedScreen() {
  const { refresh } = useAuth();
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openComments, setOpenComments] = useState<string | null>(null);
  const toast = useToast();

  const load = () => api<Post[]>("/posts/feed").then(setPosts).catch(() => setPosts([]));
  useEffect(() => {
    load();
  }, []);

  async function createPost() {
    if (!body.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const created = await api<Post & { earned: number }>("/posts", { method: "POST", body: { body } });
      setBody("");
      if (created.earned > 0) toast(`+${created.earned} ✦ for posting`, "points");
      else toast("Posted! (daily point cap reached)", "success");
      await Promise.all([load(), refresh()]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleLike(post: Post) {
    // Optimistic flip
    setPosts((ps) =>
      ps!.map((p) =>
        p.id === post.id
          ? { ...p, likedByMe: !p.likedByMe, likes: p.likes + (p.likedByMe ? -1 : 1) }
          : p,
      ),
    );
    try {
      await api(`/posts/${post.id}/like`, { method: "POST" });
    } catch {
      load(); // resync on failure
    }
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

      {posts === null && (
        <div className="space-y-3">
          <SkeletonCard />
          <SkeletonCard />
        </div>
      )}
      {posts?.length === 0 && (
        <EmptyState>No posts yet. Connect with people or post something!</EmptyState>
      )}
      <div className="space-y-3">
        {posts?.map((post) => (
          <Card key={post.id} className={post.featured ? "border-amber-400/40" : ""}>
            {post.featured && (
              <p className="mb-2 inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
                📣 Shout-out
              </p>
            )}
            <div className="mb-2 flex items-center gap-3">
              <Avatar user={post.author} size={36} />
              <div>
                <p className="text-sm font-semibold">{post.author.name}</p>
                <p className="text-xs text-slate-500">{timeAgo(post.createdAt)}</p>
              </div>
            </div>
            <p className="whitespace-pre-wrap text-sm text-slate-200">{post.body}</p>
            <div className="mt-3 flex items-center gap-4">
              <button
                className={`text-sm transition-transform active:scale-125 ${
                  post.likedByMe ? "text-rose-400" : "text-slate-400"
                }`}
                onClick={() => toggleLike(post)}
              >
                {post.likedByMe ? "♥" : "♡"} {post.likes}
              </button>
              <button
                className="text-sm text-slate-400"
                onClick={() => setOpenComments(openComments === post.id ? null : post.id)}
              >
                💬 {post.commentCount}
              </button>
            </div>
            {openComments === post.id && <Comments post={post} />}
          </Card>
        ))}
      </div>
    </div>
  );
}
