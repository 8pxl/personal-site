import { Suspense } from "react";
import type { Metadata } from "next";
import PhotosRoute from "../_components/photos/PhotosRoute";

export const metadata: Metadata = { title: "photos · keijay.me" };

// /photos loaded directly (or refreshed): the grid on its own.
export default function Photos() {
  return (
    <Suspense>
      <PhotosRoute modal={false} />
    </Suspense>
  );
}
