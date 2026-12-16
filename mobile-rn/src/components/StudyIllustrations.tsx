import { Image } from "react-native";
import mascot from "../../assets/study-mascot.png";
import laptop from "../../assets/study-lesson.png";

export function StudyMascot({ size }: { size: number }) {
  return <Image accessible={false} resizeMode="contain" source={mascot} style={{ width: size, height: size }} />;
}

export function LessonIllustration({ size }: { size: number }) {
  return <Image accessible={false} resizeMode="contain" source={laptop} style={{ width: size, height: size * 0.8 }} />;
}
