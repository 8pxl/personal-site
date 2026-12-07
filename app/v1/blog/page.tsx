import Posts from "@/app/v1/_components/blog/posts";
import Title from "@/app/v1/_components/blog/title";

export default function Blog() {
  return (
    <div className="flex flex-col gap-10">
      <Title />
      <Posts />
    </div>
  )
}
