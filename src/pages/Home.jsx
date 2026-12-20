import Hero from "../components/Hero";
import About from "../components/About";
import Journey from "../components/Journey";
import Experience from "../components/Experience";
import Projects from "../components/Projects";
import Skills from "../components/Skills";
import Achievements from "../components/Achievements";
import DailyLogsSection from "../components/DailyLogsSection";
import Contact from "../components/Contact";
import { useContent } from "../context/ContentContext";

const SECTION_COMPONENTS = {
  home: Hero,
  about: About,
  journey: Journey,
  experience: Experience,
  projects: Projects,
  skills: Skills,
  achievements: Achievements,
  dailylogs: DailyLogsSection,
  contact: Contact,
};

export default function Home() {
  const {
    content: { sections, projects },
  } = useContent();
  const realProjects = projects.items.filter((p) => !p.title.startsWith("[")).length;

  // Ensure dailylogs is present before contact even if legacy saved sections omitted it
  const orderedSections = (() => {
    const list = Array.isArray(sections) ? [...sections] : [];
    if (!list.some((s) => s.id === "dailylogs")) {
      const contactIdx = list.findIndex((s) => s.id === "contact");
      const entry = { id: "dailylogs", label: "Daily Logs", visible: true };
      if (contactIdx >= 0) list.splice(contactIdx, 0, entry);
      else list.push(entry);
    }
    return list;
  })();

  return (
    <>
      {orderedSections
        .filter((s) => s.visible !== false && SECTION_COMPONENTS[s.id])
        .map((s) => {
          const SectionComp = SECTION_COMPONENTS[s.id];
          return (
            <div key={s.id}>
              {s.id === "about" ? <SectionComp projectCount={realProjects} /> : <SectionComp />}
            </div>
          );
        })}
    </>
  );
}
