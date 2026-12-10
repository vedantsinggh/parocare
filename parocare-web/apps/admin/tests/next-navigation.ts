export const testRouter = {
  push: () => undefined,
  replace: () => undefined,
  params: {} as Record<string, string>,
};

export function useRouter() {
  return { push: testRouter.push, replace: testRouter.replace };
}

export function useParams<T extends Record<string, string>>() {
  return testRouter.params as T;
}
