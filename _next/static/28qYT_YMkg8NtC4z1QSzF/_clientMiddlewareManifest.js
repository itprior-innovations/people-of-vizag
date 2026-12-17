self.__MIDDLEWARE_MATCHERS = [
  {
    "regexp": "^\\/people-of-vizag(?:\\/(_next\\/data\\/[^/]{1,}))?(?:\\/((?!_next\\/static|_next\\/image|models\\/|audio\\/|.*\\.(?:svg|png|jpg|jpeg|webp|glb|gltf|woff2?|mp3|ogg)$).*))(\\.json|\\.rsc|\\.segments\\/.+\\.segment\\.rsc)?[\\/#\\?]?$",
    "originalSource": "/((?!_next/static|_next/image|models/|audio/|.*\\.(?:svg|png|jpg|jpeg|webp|glb|gltf|woff2?|mp3|ogg)$).*)"
  }
];self.__MIDDLEWARE_MATCHERS_CB && self.__MIDDLEWARE_MATCHERS_CB()