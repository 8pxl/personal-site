import PhotosParallaxGrid from "@/app/v1/_components/photos/PhotosParallaxGrid";
import { photos } from "@/content/photos";

export default function Photos() {
  return <PhotosParallaxGrid photos={photos} />;
}
