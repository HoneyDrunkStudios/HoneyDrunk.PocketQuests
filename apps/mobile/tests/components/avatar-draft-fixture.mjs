export function avatarDraftFixture() {
  const values = new Map();
  return {
    async loadAvatarDraft(owner, kind) {
      return values.get(`${owner}/${kind}`) ?? null;
    },
    async saveAvatarDraft(owner, kind, code) {
      const key = `${owner}/${kind}`;
      if (code === null) values.delete(key);
      else values.set(key, code);
    },
  };
}
