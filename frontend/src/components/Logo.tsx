import { SideByMark } from "@/components/brand/SideByMark";

interface LogoProps {
  className?: string;
  alt?: string;
}

export const Logo = ({ className, alt = "SideBy" }: LogoProps) => <SideByMark className={className} title={alt} />;

export default Logo;
