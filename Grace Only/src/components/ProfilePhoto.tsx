import { useState, type ComponentPropsWithoutRef } from 'react';
import { DEFAULT_PHOTO_HEAD, resolveProfilePhoto } from '../config/defaultBrainConfig';

type ProfilePhotoProps = Omit<ComponentPropsWithoutRef<'img'>, 'onError'>;

export default function ProfilePhoto({ src, ...props }: ProfilePhotoProps) {
  const source = resolveProfilePhoto(src);
  return <ProfilePhotoImage key={source} src={source} {...props} />;
}

function ProfilePhotoImage({ src, ...props }: ProfilePhotoProps) {
  const [failed, setFailed] = useState(false);
  return (
    <img
      {...props}
      src={failed ? DEFAULT_PHOTO_HEAD : src}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}
