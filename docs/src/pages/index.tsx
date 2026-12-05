import { Redirect } from '@docusaurus/router';
import useBaseUrl from '@docusaurus/useBaseUrl';
import type { ReactNode } from 'react';


export default function Home(): ReactNode {
  const url = useBaseUrl("/docs/overview");
  return <Redirect to={url} />;
}
