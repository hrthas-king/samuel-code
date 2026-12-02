// The production icon for Samuel.
import appIconUrl from "../../../../assets/prod/samuel-black-web-apple-touch-180.png";

export function SamuelAppIcon(props: { readonly className?: string }) {
  return <img src={appIconUrl} alt="" className={props.className} />;
}
