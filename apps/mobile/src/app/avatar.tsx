import { Page } from "../session/session-page";
import { AvatarEditor } from "../features/profile/avatar-editor";

export default function Avatar() {
  return (
    <Page scroll={false}>
      <AvatarEditor />
    </Page>
  );
}
