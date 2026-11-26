/** Vite raw imports ("./file.sql?raw"), used to run a migration's SQL in tests. */
declare module "*?raw" {
  const content: string;
  export default content;
}
