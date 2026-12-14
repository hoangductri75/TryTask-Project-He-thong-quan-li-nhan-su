import { fileUrl } from '../api/profile';

type Props = { name: string; url?: string | null; size?: number };

// Ảnh đại diện; chưa có ảnh thì hiện chữ cái đầu của tên
export default function Avatar({ name, url, size = 36 }: Props) {
  const src = fileUrl(url);
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  return src ? (
    <img className="pavatar pavatar--img" src={src} alt="" style={style} />
  ) : (
    <span className="pavatar" aria-hidden="true" style={style}>
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}
