import { Quote, Star } from "lucide-react";
import { LANDING_TESTIMONIALS } from "../data/landingContent";

export function TestimonialsSection() {
  return (
    <section
      id="testimonials"
      className="flex min-h-[calc(100svh-64px)] scroll-mt-16 flex-col justify-center border-b border-white/10 bg-gradient-to-b from-[#07071a] to-[#0b0b22] px-4 py-10 sm:px-6 md:min-h-[calc(100svh-72px)] md:scroll-mt-[72px] md:snap-start md:py-12 lg:px-10"
    >
      <div className="mx-auto w-full max-w-7xl 2xl:max-w-screen-2xl">
        <div className="mx-auto mb-8 max-w-xl text-center md:mb-12">
          <div className="mb-2 text-xs font-bold uppercase tracking-[0.08em] text-cyan-400">
            Testimonials
          </div>
          <h2 className="mb-3 text-2xl font-extrabold text-white sm:text-3xl md:text-4xl">
            What candidates say
          </h2>
          <p className="text-sm text-slate-300 sm:text-base">
            Stories from job seekers preparing smarter with JobPrep AI.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          {LANDING_TESTIMONIALS.map((review) => (
            <article
              key={review.id}
              className="flex flex-col justify-between rounded-3xl border border-white/10 bg-white/[0.04] p-7 transition-all duration-300 hover:-translate-y-1 hover:border-cyan-500/40 sm:p-8"
            >
              <div>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <div
                    className="flex items-center gap-1 text-amber-400"
                    aria-label={`${review.rating} out of 5 stars`}
                  >
                    {Array.from({ length: review.rating }).map((_, idx) => (
                      <Star key={idx} className="size-4 fill-current" />
                    ))}
                  </div>
                  <Quote className="size-5 text-violet-400/50" />
                </div>
                <p className="mb-6 text-sm leading-relaxed text-slate-200 sm:text-[15px]">
                  &ldquo;{review.quote}&rdquo;
                </p>
              </div>

              <div className="flex items-center gap-3 border-t border-white/10 pt-4">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-600 to-cyan-500 text-xs font-extrabold text-white">
                  {review.initials}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">
                    {review.name}
                  </div>
                  <div className="truncate text-xs text-slate-400">
                    {review.role}
                  </div>
                </div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
