import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "@/components/ui/icons";
import styles from "./lifestyle.module.css";

const scenes = [
  { title: "Для відпочинку", image: "/lifestyle-leisure.webp" },
  { title: "Для спорту", image: "/lifestyle-sport.webp" },
  { title: "Для подорожей", image: "/lifestyle-travel.webp" },
  { title: "Для роботи", image: "/lifestyle-desk.webp" },
];

export function Lifestyle() {
  return (
    <section className={`wrap ${styles.section}`} aria-labelledby="lifestyle-title">
      <div className="section-head">
        <h2 id="lifestyle-title" className="section-title">Для кожного моменту</h2>
        <Link href="/catalog" className={styles.all}>Увесь каталог <ArrowRightIcon /></Link>
      </div>
      <ul className={styles.grid}>
        {scenes.map((scene) => (
          <li key={scene.title}>
            <Link href="/catalog" className={styles.tile} aria-label={`${scene.title} — перейти до каталогу`}>
              <Image src={scene.image} alt="" fill sizes="(max-width: 760px) 50vw, 25vw" />
              <span>{scene.title} <ArrowRightIcon /></span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
