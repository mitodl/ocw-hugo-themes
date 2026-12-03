// webpack's asset/resource rule turns an image import into its emitted URL
declare module "*.png" {
  const src: string
  export default src
}

declare module "*.svg" {
  // each module block is its own scope, so there is nothing to combine
  // eslint-disable-next-line one-var
  const src: string
  export default src
}
