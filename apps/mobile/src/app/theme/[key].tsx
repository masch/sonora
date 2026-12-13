import ExperiencesScreen from '@/components/experiences-view';
import { useLocalSearchParams } from 'expo-router';

export default function ThemeScreen() {
  const { key } = useLocalSearchParams<{ key: string }>();

  return <ExperiencesScreen themeKey={key} />;
}
