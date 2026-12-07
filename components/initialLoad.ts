// True once the app has hydrated from the first server render. Lets
// components tell "the page was loaded from the server" (initial load or
// refresh) apart from "mounted by a client-side navigation".
let done = false;

export const isInitialLoadDone = () => done;
export const markInitialLoadDone = () => {
  done = true;
};
