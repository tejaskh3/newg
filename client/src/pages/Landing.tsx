import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import LogoScatter from '../components/LogoScatter';

function Landing() {
  const heroRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);

  useEffect(() => {
    let ticking = false;

    const update = () => {
      ticking = false;
      const hero = heroRef.current;
      const content = contentRef.current;
      if (!hero || !content) return;

      const heroTop = hero.offsetTop;
      const scrollRange = hero.offsetHeight - window.innerHeight;
      const raw = scrollRange > 0 ? (window.scrollY - heroTop) / scrollRange : 0;
      const p = Math.min(1, Math.max(0, raw));
      progressRef.current = p;

      const fadeStart = 0.2;
      const fadeP = Math.min(1, Math.max(0, (p - fadeStart) / (1 - fadeStart)));
      content.style.opacity = String(1 - fadeP);
      content.style.transform = `translateY(${fadeP * -50}px) scale(${1 - fadeP * 0.06})`;
    };

    const onScroll = () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    };

    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <div className="landing">
      <section className="landing-hero" ref={heroRef}>
        <div className="landing-hero__pin">
          <div className="landing-hero__canvas">
            <LogoScatter progressRef={progressRef} />
          </div>

          <div className="landing-hero__content" ref={contentRef}>
            <div className="landing-hero__card">
              <div className="hero__stamp hero__stamp--big">12 outlets, 0 spin</div>
              <h1 className="landing-title">
                EVERY SIDE
                <br />
                OF THE STORY
                <br />
                <span>ON ONE PAGE.</span>
              </h1>
              <p className="landing-sub">
                We scrape it, cluster it, and make the left, right, and center explain themselves —
                side by side, every single day.
              </p>
              <Link to="/app" className="btn btn--primary btn--big">
                ⚡ READ TODAY'S DIGEST →
              </Link>
            </div>
            <div className="scroll-hint">↓ scroll — it gets messy</div>
          </div>
        </div>
      </section>

      <section className="landing-features">
        <h2 className="landing-features__heading">
          how it doesn't lie to you <span>(probably)</span>
        </h2>
        <div className="feature-grid">
          <div className="feature-card" data-leaning="left">
            <span className="framing__tag">step 1</span>
            <h3>ingest everything</h3>
            <p>RSS, YouTube transcripts, Reddit threads — every leaning, same pipeline, no cherry-picking.</p>
          </div>
          <div className="feature-card" data-leaning="center">
            <span className="framing__tag">step 2</span>
            <h3>cluster the noise</h3>
            <p>An LLM groups hundreds of articles into the handful of stories actually worth your time.</p>
          </div>
          <div className="feature-card" data-leaning="right">
            <span className="framing__tag">step 3</span>
            <h3>frame every angle</h3>
            <p>Left, right, and center get their own reasoning, emphasis, omissions — and a steelman.</p>
          </div>
          <div className="feature-card" data-leaning="other">
            <span className="framing__tag">step 4</span>
            <h3>flag the disputes</h3>
            <p>Facts nobody agrees on get called out explicitly, instead of quietly picked for you.</p>
          </div>
        </div>
      </section>

      <section className="landing-cta">
        <h2>
          stop reading <span>one</span> side.
        </h2>
        <Link to="/app" className="btn btn--zap btn--big">
          ⚡ OPEN THE DIGEST
        </Link>
      </section>

      <footer className="credits">a personal build — not an actual newsroom, just very online</footer>
    </div>
  );
}

export default Landing;
