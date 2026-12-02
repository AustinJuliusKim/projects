import { useParams } from "react-router-dom";
import Nav from "../components/Nav";
import Footer from "../components/Footer";
import { posts } from "../posts";
import { postsForTag, tagLabel } from "../tag-utils.mjs";
import { useReveal } from "../reveal";
import "./blog.css";

export default function Tag() {
  useReveal();
  const { tag } = useParams<{ tag: string }>();
  const label = tag === undefined ? undefined : tagLabel(posts, tag);
  const tagged = tag === undefined ? [] : postsForTag(posts, tag);

  if (label === undefined) {
    return (
      <>
        <Nav />
        <main id="main" className="blog-page">
          <div className="wrap">
            <h1 className="b-title">Tag not found</h1>
            <p className="b-desc">
              No published posts use that tag. <a href="/blog">See everything published</a>.
            </p>
          </div>
        </main>
        <Footer />
      </>
    );
  }

  return (
    <>
      <Nav />
      <main id="main" className="blog-page">
        <div className="wrap">
          <p className="eyebrow">Writing</p>
          <h1 className="b-title">Posts tagged “{label}”</h1>
          <ul className="b-list" data-reveal>
            {tagged.map((post) => (
              <li key={post.slug} className="b-item">
                <h2 className="b-item-title">
                  <a href={`/blog/${post.slug}`}>{post.title}</a>
                </h2>
                <p className="b-meta">
                  <time dateTime={post.date}>{post.dateDisplay}</time>
                </p>
                <p className="b-desc">{post.description}</p>
              </li>
            ))}
          </ul>
        </div>
        <div className="wrap b-back">
          <a href="/blog">← All posts</a>
        </div>
      </main>
      <Footer />
    </>
  );
}
