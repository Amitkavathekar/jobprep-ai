import { Quote, Star } from "lucide-react";
import { LANDING_TESTIMONIALS } from "../data/landingContent";

export function TestimonialsSection() {
  return (
    <section
      aria-labelledby="testimonials-heading"
      className="relative z-10 flex flex-1 flex-col justify-center px-4 py-8 sm:px-6 md:py-10 lg:px-10"
    >
      <div className="mx-auto w-full max-w-6xl 2xl:max-w-7xl">
        <div className="mx-auto mb-7 max-w-xl text-center md:mb-9">
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-cyan-500/20 bg-cyan-500/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.1em] text-cyan-300">
            Testimonials
          </div>
          <p
            id="testimonials-heading"
            className="text-xl font-bold tracking-tight text-white sm:text-3xl md:text-4xl"
          >
            What candidates say
          </p>

        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-3 lg:gap-6">
          {LANDING_TESTIMONIALS.map((review) => (
            <article
              key={review.id}
              className="group relative flex flex-col justify-between overflow-hidden rounded-2xl border border-white/[0.08] bg-gradient-to-b from-white/[0.05] to-white/[0.02] p-6 backdrop-blur-sm transition-all duration-300 hover:-translate-y-1 hover:border-cyan-400/35 hover:from-white/[0.07] hover:shadow-[0_14px_38px_-14px_rgba(6,182,212,0.22)]"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-6 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/30 to-transparent opacity-60 transition-opacity duration-300 group-hover:opacity-100"
              />

              <div>
                <div className="mb-4 flex items-center h-0 justify-between gap-2">
                  <div
                    className="flex items-center gap-1 text-amber-400/90"
                    aria-label={`${review.rating} out of 5 stars`}
                  >
                    {Array.from({ length: review.rating }).map((_, idx) => (
                      <Star key={idx} className="size-3.5 fill-current" />
                    ))}
                  </div>
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-white/[0.07] bg-white/[0.03] text-cyan-300/60">
                    <Quote className="size-3.5" />
                  </span>
                </div>
                <p className="mb-5 text-sm leading-relaxed text-slate-300 sm:text-[15px]">
                  &ldquo;{review.quote}&rdquo;
                </p>
              </div>

              <div className="flex h-10 items-center gap-3 border-t border-white/[0.07] pt-4">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-violet-600/90 to-cyan-500/90 text-xs font-bold text-white ring-1 ring-white/15">
                  {review.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={review.avatar}
                      alt={review.name}
                      className="h-full w-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    review.initials
                  )}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-white">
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
