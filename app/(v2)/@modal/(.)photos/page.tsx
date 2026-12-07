import { Suspense } from "react";
import PhotosRoute from "../../_components/photos/PhotosRoute";

// /photos opened from within the site: intercepted, so the grid opens over
// the page that's already there instead of replacing it.
export default function PhotosModal() {
  return (
    <Suspense>
      <PhotosRoute modal />
    </Suspense>
  );
}
