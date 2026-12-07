import Starfield from "@/app/v1/_components/starfield";
// import Planets from "@/app/v1/_components/planets";
import Tabbar from "@/app/v1/_components/tabbar";
import ScrollWrapper from "@/components/scrollWrapper";
import Hero from "@/app/v1/_components/hero";
import SocialLinks from "@/app/v1/_components/socials";
import Email from "@/app/v1/_components/email";
import Divider from "@/app/v1/_components/divider";
import About from "@/app/v1/_components/about";
import Works from "@/app/v1/_components/works";
import Footer from "@/app/v1/_components/footer";
//https://coolors.co/283044-78a1bb-ebf5ee-bfa89e-8b786d

export default function Home() {
  const height = 1000;
  return (
    <div className="flex flex-col">
      <Hero />
      <Divider />
      <About />
      <Divider />
      <Works />
      <Footer />
    </div>
  );
}

