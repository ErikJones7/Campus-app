import { router } from 'expo-router';
import { ProfileForm } from '@/components/ProfileForm';
import { goBack } from '@/lib/nav';

export default function EditProfile() {
  return <ProfileForm mode="edit" onSaved={goBack} />;
}
