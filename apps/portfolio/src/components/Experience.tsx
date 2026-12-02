import { experience } from "../data";

export default function Experience() {
  return (
    <section id="experience" aria-labelledby="experience-h" data-reveal>
      <div className="wrap">
        <p className="eyebrow">Experience</p>
        <h2 id="experience-h" style={{ margin: "0 0 28px", fontSize: "1.6rem" }}>
          Where I&apos;ve done it before.
        </h2>
        <ol className="timeline">
          {experience.map((job) => (
            <li className="tl-item" key={job.company}>
              <article className="card job">
                <h3>{job.company}</h3>
                <p className="job-meta">
                  <span className="job-role">{job.role}</span>
                  <span className="job-period">{job.period}</span>
                </p>
                <ul className="highlights">
                  {job.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </article>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
