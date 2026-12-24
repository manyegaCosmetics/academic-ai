import React, { useState } from "react";
import { motion } from "framer-motion";
import { ArrowRight, Check, Menu, X } from "lucide-react";
import { AuthModalMode } from "./AuthModal";

interface LandingPageProps {
  isAuthenticated: boolean;
  onOpenAuth: (mode: AuthModalMode) => void;
  onEnterWorkspace: () => void;
}

const CAPABILITIES = [
  {
    index: "01",
    title: "Assignment Helper",
    description:
      "Break down calculus derivations, economics problem sets, essays, and lab questions step by step so every intermediate assumption stays clear.",
    meta: "STEM & Humanities · Step-by-step derivations",
  },
  {
    index: "02",
    title: "MATLAB AI Lab",
    description:
      "Generate vectorized scripts, debug matrix dimension errors, document simulations, and export clean .m files ready for coursework or research.",
    meta: "Control Systems · Signal Processing · .m Export",
  },
  {
    index: "03",
    title: "Research Studio",
    description:
      "Structure literature review matrices, tighten research questions, design methodologies, and format citations in APA 7, MLA 9, IEEE, or Chicago.",
    meta: "Literature Matrices · Honest Search Strings",
  },
  {
    index: "04",
    title: "Data Analysis Studio",
    description:
      "Upload CSV datasets to compute real summary statistics, visualize distributions with interactive charts, and get statistical test guidance.",
    meta: "CSV Parsing · Recharts · Test Selection",
  },
  {
    index: "05",
    title: "Writing Studio",
    description:
      "Refine thesis chapters, abstracts, journal manuscripts, and statements of purpose while preserving your scholarly voice and factual claims.",
    meta: "IMRaD · Clarity Editing · Editorial Notes",
  },
  {
    index: "06",
    title: "Unified AI Studio",
    description:
      "One flexible scholarly workspace for coding in Python or R, building study guides, structuring rubrics, and persisting every session to the cloud.",
    meta: "Cloud History · Saved Files · Project Linking",
  },
];

const WORKFLOW_STEPS = [
  {
    number: "01",
    title: "Create a persistent academic project",
    description:
      "Organize each course module, lab report, or thesis chapter inside its own workspace folder linked to your account.",
  },
  {
    number: "02",
    title: "Work inside the specialized studio",
    description:
      "Attach CSV datasets, MATLAB scripts, or essay drafts directly into Assignment Helper, MATLAB AI Lab, Data Analysis, or Writing Studio.",
  },
  {
    number: "03",
    title: "Save outputs, files, and citations",
    description:
      "Store scripts and markdown drafts to your cloud file library, resume conversation threads anytime, and export work cleanly.",
  },
];

const TESTIMONIALS = [
  {
    quote:
      "Before switching to Academic AI, my MATLAB scripts, literature notes, and regression tables lived across five separate apps. Now our entire robotics capstone shares one clean workspace and debugging Simulink-adjacent matrix code takes minutes instead of an evening.",
    name: "Maya Osei",
    role: "M.S. Candidate in Mechanical Engineering",
    institution: "University of Michigan",
    avatar: "/src/assets/images/avatar_student_maya_1798044610112.jpg",
  },
  {
    quote:
      "I rely on the Research Studio and Data Analysis Studio during manuscript prep. The fact that it refuses to invent fake DOIs and computes real CSV summary statistics locally before suggesting tests makes it trustworthy for serious academic work.",
    name: "Dr. David Lindholm",
    role: "Postdoctoral Fellow, Applied Economics",
    institution: "Uppsala University",
    avatar: "/src/assets/images/avatar_researcher_david_1798044610009.jpg",
  },
];

const PLANS = [
  {
    id: "free",
    name: "Free",
    audience: "For coursework & daily study",
    monthly: 0,
    annual: 0,
    cta: "Start Free Workspace",
    highlighted: false,
    limits: [
      "All 6 academic studios included",
      "Up to 20 saved projects in cloud storage",
      "CSV upload & interactive charting",
      "Markdown & .m script file export",
      "Persistent conversation history",
    ],
  },
  {
    id: "student",
    name: "Student Pro",
    audience: "For intensive semesters & labs",
    monthly: 12,
    annual: 9,
    cta: "Get Started",
    highlighted: true,
    limits: [
      "Everything in Free Workspace",
      "Extended context window for full drafts",
      "Priority comprehensive reasoning mode",
      "Unlimited project folders & file versions",
      "Multi-style citation formatting presets",
    ],
  },
  {
    id: "researcher",
    name: "Researcher",
    audience: "For thesis, PhD & faculty teams",
    monthly: 29,
    annual: 24,
    cta: "Get Started",
    highlighted: false,
    limits: [
      "Everything in Student Pro",
      "High-volume dataset & manuscript review",
      "Dedicated research workflow templates",
      "Priority billing & institutional invoicing",
      "Early access to new computational labs",
    ],
  },
];

export const LandingPage: React.FC<LandingPageProps> = ({
  isAuthenticated,
  onOpenAuth,
  onEnterWorkspace,
}) => {
  const [billingCycle, setBillingCycle] = useState<"monthly" | "annual">("monthly");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const primaryAction = () => {
    if (isAuthenticated) {
      onEnterWorkspace();
    } else {
      onOpenAuth("register");
    }
  };

  return (
    <div className="min-h-screen bg-white text-[#0B132B]">
      {/* Strict 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <a
            href="#top"
            className="text-lg font-bold tracking-tight text-[#0B132B] whitespace-nowrap shrink-0"
            style={{ fontFamily: "var(--font-display)" }}
          >
            Academic AI
          </a>

          {/* Zone 2: 4 concise single-line nav links */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600">
            <a
              href="#features"
              className="hover:text-[#0B132B] transition-colors whitespace-nowrap shrink-0"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#0B132B] transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <a
              href="#pricing"
              className="hover:text-[#0B132B] transition-colors whitespace-nowrap shrink-0"
            >
              Pricing
            </a>
            <a
              href="#testimonials"
              className="hover:text-[#0B132B] transition-colors whitespace-nowrap shrink-0"
            >
              Testimonials
            </a>
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={isAuthenticated ? onEnterWorkspace : () => onOpenAuth("login")}
              className="hidden sm:inline-flex px-4 py-2 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              {isAuthenticated ? "Open Workspace" : "Sign In"}
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 text-[#0B132B]"
              aria-label="Toggle navigation menu"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-6 py-4 space-y-3">
            <a
              href="#features"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-sm font-medium text-slate-700 py-1"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-sm font-medium text-slate-700 py-1"
            >
              How It Works
            </a>
            <a
              href="#pricing"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-sm font-medium text-slate-700 py-1"
            >
              Pricing
            </a>
            <a
              href="#testimonials"
              onClick={() => setMobileMenuOpen(false)}
              className="block text-sm font-medium text-slate-700 py-1"
            >
              Testimonials
            </a>
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                if (isAuthenticated) onEnterWorkspace();
                else onOpenAuth("login");
              }}
              className="w-full mt-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#0B132B] rounded-lg"
            >
              {isAuthenticated ? "Open Workspace" : "Sign In"}
            </button>
          </div>
        )}
      </header>

      <main id="top">
        {/* Hero Section — balanced 2-column split */}
        <section className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-24">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 flex flex-col justify-center"
            >
              <p className="text-sm font-semibold text-[#2563EB] tracking-tight mb-4">
                Academic Assignments Made Easy
              </p>
              <h1 className="text-[clamp(2.25rem,4vw,3.5rem)] font-bold leading-[1.1] tracking-[-0.03em] text-[#0B132B]">
                Every studio for serious study and research, unified in one workspace.
              </h1>
              <p className="mt-6 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Academic AI helps university students, college learners, and researchers solve
                assignments step by step, write verified MATLAB code, analyze real CSV datasets,
                and refine manuscripts—with cloud projects, files, and conversation history saved
                to your account.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={primaryAction}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#0B132B] hover:bg-[#1C2541] rounded-lg transition-colors whitespace-nowrap"
                >
                  <span>{isAuthenticated ? "Enter Your Workspace" : "Start Free Workspace"}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#features"
                  className="inline-flex items-center px-5 py-3 text-sm font-medium text-[#0B132B] hover:text-[#2563EB] transition-colors whitespace-nowrap"
                >
                  Explore the 6 Studios
                </a>
              </div>

              <div className="mt-10 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
                <span>6 specialized studios</span>
                <span aria-hidden="true">·</span>
                <span>Cloud-synced projects &amp; files</span>
                <span aria-hidden="true">·</span>
                <span>APA, MLA, IEEE &amp; Chicago support</span>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, scale: 0.985 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className="lg:col-span-6 relative rounded-xl overflow-hidden bg-gradient-to-br from-[#0B132B] to-[#1C2541] min-h-[320px] lg:min-h-[460px]"
            >
              <img
                src="/src/assets/images/hero_academic_studio_1798044608652.jpg"
                alt="University student working in a sunlit modern research library with textbooks and laptop"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </motion.div>
          </div>
        </section>

        {/* Platform Introduction Strip */}
        <section className="border-y border-slate-200 bg-[#F8FAFC]">
          <div className="max-w-7xl mx-auto px-6 py-12 lg:py-16 grid md:grid-cols-12 gap-8 items-center">
            <div className="md:col-span-5">
              <h2 className="text-2xl sm:text-3xl font-bold text-[#0B132B] tracking-tight">
                Built around the real workflow of a semester.
              </h2>
            </div>
            <div className="md:col-span-7 grid sm:grid-cols-3 gap-6">
              <div>
                <p className="text-2xl font-bold text-[#0B132B] tabular-nums">6 Studios</p>
                <p className="mt-1 text-sm text-slate-600">
                  Dedicated prompts, file modes, and tools per discipline.
                </p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#0B132B] tabular-nums">100% Cloud</p>
                <p className="mt-1 text-sm text-slate-600">
                  Projects, scripts, and chats saved in Firestore per account.
                </p>
              </div>
              <div>
                <p className="text-2xl font-bold text-[#0B132B] tabular-nums">Zero Fabrications</p>
                <p className="mt-1 text-sm text-slate-600">
                  Real CSV math and honest search guidance instead of fake DOIs.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Overview — Editorial Bento & Numbered List */}
        <section id="features" className="max-w-7xl mx-auto px-6 py-20 lg:py-24">
          <div className="max-w-2xl mb-14">
            <p className="text-sm font-semibold text-[#6D28D9] mb-2">Platform Capabilities</p>
            <h2 className="text-3xl sm:text-4xl font-bold text-[#0B132B] tracking-tight">
              Six specialized workspaces sharing one account and file library.
            </h2>
          </div>

          {/* Two asymmetric spotlight showcases */}
          <div className="grid lg:grid-cols-12 gap-8 mb-14 items-stretch">
            <div className="lg:col-span-7 rounded-xl border border-slate-200 overflow-hidden bg-white flex flex-col">
              <div className="aspect-[16/10] bg-[#0B132B] overflow-hidden">
                <img
                  src="/src/assets/images/feature_matlab_lab_1798044609547.jpg"
                  alt="MATLAB AI Lab workstation displaying a 3D surface mesh and control waveforms"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500 mb-2">
                    02 · Computational Engineering · .m Export
                  </p>
                  <h3 className="text-2xl font-bold text-[#0B132B] tracking-tight">
                    MATLAB AI Lab
                  </h3>
                  <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                    Generate commented, vectorized MATLAB scripts for ODE solvers, Fourier
                    transforms, PID controllers, and finite difference grids. Paste runtime errors
                    to get root-cause explanations and clean patches you can save directly to your
                    file library.
                  </p>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 overflow-hidden bg-white flex flex-col">
              <div className="aspect-[4/3] bg-[#0B132B] overflow-hidden">
                <img
                  src="/src/assets/images/feature_research_desk_1798044609310.jpg"
                  alt="Academic researcher desk with peer-reviewed journals and handwritten notes"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs text-slate-500 mb-2">
                    03 · Scholarly Synthesis · APA, IEEE &amp; MLA
                  </p>
                  <h3 className="text-2xl font-bold text-[#0B132B] tracking-tight">
                    Research &amp; Writing Studios
                  </h3>
                  <p className="mt-3 text-sm sm:text-base text-slate-600 leading-relaxed">
                    Frame literature matrices, validate methodology choices, and tighten prose
                    across IMRaD manuscripts and thesis chapters with transparent editorial notes.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Complete 6-studio index */}
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-x-10 gap-y-10 pt-8 border-t border-slate-200">
            {CAPABILITIES.map((cap) => (
              <div key={cap.index} className="flex flex-col">
                <span className="font-mono text-xs font-medium text-[#2563EB] tabular-nums">
                  {cap.index}
                </span>
                <h3 className="mt-2 text-lg font-bold text-[#0B132B] tracking-tight">
                  {cap.title}
                </h3>
                <p className="mt-2 text-sm text-slate-600 leading-relaxed flex-1">
                  {cap.description}
                </p>
                <p className="mt-4 text-xs text-slate-500">{cap.meta}</p>
              </div>
            ))}
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="bg-[#0B132B] text-white py-20 lg:py-24">
          <div className="max-w-7xl mx-auto px-6">
            <div className="max-w-2xl mb-14">
              <p className="text-sm font-semibold text-blue-300 mb-2">How It Works</p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight">
                From blank problem statement to organized submission in three steps.
              </h2>
            </div>
            <div className="grid md:grid-cols-3 gap-10 lg:gap-12 pt-8 border-t border-white/15">
              {WORKFLOW_STEPS.map((step) => (
                <div key={step.number}>
                  <span className="font-mono text-sm text-blue-300 tabular-nums">
                    {step.number}
                  </span>
                  <h3 className="mt-3 text-xl font-semibold tracking-tight text-white">
                    {step.title}
                  </h3>
                  <p className="mt-3 text-sm text-slate-300 leading-relaxed">
                    {step.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Testimonials */}
        <section id="testimonials" className="max-w-7xl mx-auto px-6 py-20 lg:py-24">
          <div className="max-w-2xl mb-12">
            <p className="text-sm font-semibold text-[#2563EB] mb-2">From the Community</p>
            <h2 className="text-3xl sm:text-4xl font-bold text-[#0B132B] tracking-tight">
              Trusted by graduate students and university researchers.
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-8 items-stretch">
            {TESTIMONIALS.map((item) => (
              <figure
                key={item.name}
                className="rounded-xl border border-slate-200 bg-white p-8 flex flex-col justify-between"
              >
                <blockquote className="text-base text-slate-700 leading-relaxed">
                  &ldquo;{item.quote}&rdquo;
                </blockquote>
                <figcaption className="mt-8 flex items-center gap-4 pt-6 border-t border-slate-100">
                  <div className="w-12 h-12 rounded-full overflow-hidden bg-slate-200 shrink-0">
                    <img
                      src={item.avatar}
                      alt={item.name}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <p className="text-sm font-bold text-[#0B132B]">{item.name}</p>
                    <p className="text-xs text-slate-500">
                      {item.role} · {item.institution}
                    </p>
                  </div>
                </figcaption>
              </figure>
            ))}
          </div>
        </section>

        {/* Pricing */}
        <section id="pricing" className="border-t border-slate-200 bg-[#F8FAFC] py-20 lg:py-24">
          <div className="max-w-7xl mx-auto px-6">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
              <div className="max-w-xl">
                <p className="text-sm font-semibold text-[#6D28D9] mb-2">Pricing</p>
                <h2 className="text-3xl sm:text-4xl font-bold text-[#0B132B] tracking-tight">
                  Start free, scale when your research demands more.
                </h2>
              </div>

              <div className="inline-flex items-center p-1 bg-white border border-slate-200 rounded-lg self-start">
                <button
                  type="button"
                  onClick={() => setBillingCycle("monthly")}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    billingCycle === "monthly"
                      ? "bg-[#0B132B] text-white"
                      : "text-slate-600 hover:text-[#0B132B]"
                  }`}
                >
                  Monthly
                </button>
                <button
                  type="button"
                  onClick={() => setBillingCycle("annual")}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    billingCycle === "annual"
                      ? "bg-[#0B132B] text-white"
                      : "text-slate-600 hover:text-[#0B132B]"
                  }`}
                >
                  Annual (Save 20%)
                </button>
              </div>
            </div>

            <div className="grid md:grid-cols-3 gap-6 items-stretch">
              {PLANS.map((plan) => {
                const price = billingCycle === "monthly" ? plan.monthly : plan.annual;
                return (
                  <div
                    key={plan.id}
                    className={`rounded-xl p-8 flex flex-col justify-between ${
                      plan.highlighted
                        ? "bg-[#0B132B] text-white border border-[#0B132B]"
                        : "bg-white text-[#0B132B] border border-slate-200"
                    }`}
                  >
                    <div>
                      <p
                        className={`text-xs font-medium ${
                          plan.highlighted ? "text-blue-300" : "text-slate-500"
                        }`}
                      >
                        {plan.audience}
                      </p>
                      <h3 className="mt-2 text-2xl font-bold tracking-tight">{plan.name}</h3>
                      <div className="mt-5 flex items-baseline gap-1.5">
                        <span className="text-4xl font-bold tabular-nums">${price}</span>
                        <span
                          className={`text-sm ${
                            plan.highlighted ? "text-slate-300" : "text-slate-500"
                          }`}
                        >
                          / month
                        </span>
                      </div>

                      <ul className="mt-8 space-y-3">
                        {plan.limits.map((line) => (
                          <li key={line} className="flex items-start gap-2.5 text-sm">
                            <Check
                              className={`w-4 h-4 shrink-0 mt-0.5 ${
                                plan.highlighted ? "text-blue-400" : "text-[#2563EB]"
                              }`}
                            />
                            <span
                              className={
                                plan.highlighted ? "text-slate-200" : "text-slate-600"
                              }
                            >
                              {line}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      onClick={primaryAction}
                      className={`mt-8 w-full py-2.5 px-4 text-sm font-semibold rounded-lg transition-colors whitespace-nowrap ${
                        plan.highlighted
                          ? "bg-[#2563EB] hover:bg-blue-500 text-white"
                          : "bg-[#0B132B] hover:bg-[#1C2541] text-white"
                      }`}
                    >
                      {plan.cta}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Closing CTA */}
        <section className="max-w-7xl mx-auto px-6 py-20 lg:py-24 text-center">
          <h2 className="text-3xl sm:text-4xl font-bold text-[#0B132B] tracking-tight max-w-2xl mx-auto">
            Ready to bring your coursework, code, and research into one place?
          </h2>
          <p className="mt-4 text-base text-slate-600 max-w-xl mx-auto">
            Create your free Academic AI account in seconds and save your first project to the
            cloud.
          </p>
          <button
            type="button"
            onClick={primaryAction}
            className="mt-8 inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-[#2563EB] hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
          >
            <span>{isAuthenticated ? "Go to Dashboard" : "Create Free Account"}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-[#0B132B] text-slate-300 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-6 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div>
            <p
              className="text-lg font-bold text-white tracking-tight"
              style={{ fontFamily: "var(--font-display)" }}
            >
              Academic AI
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Academic Assignments Made Easy · University &amp; Research Workspace
            </p>
          </div>

          <nav className="flex flex-wrap items-center gap-6 text-sm">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#pricing" className="hover:text-white transition-colors">
              Pricing
            </a>
            <a href="#testimonials" className="hover:text-white transition-colors">
              Testimonials
            </a>
            <button
              type="button"
              onClick={isAuthenticated ? onEnterWorkspace : () => onOpenAuth("login")}
              className="hover:text-white transition-colors"
            >
              {isAuthenticated ? "Dashboard" : "Sign In"}
            </button>
          </nav>

          <p className="text-xs text-slate-400">
            &copy; {new Date().getFullYear()} Academic AI. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
};
